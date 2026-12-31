// Runs the real services against the local Firebase emulator: npm run test:emulator
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { signInAnonymously, signOut } from 'firebase/auth';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

vi.hoisted(() => {
    for (const key of ['API_KEY', 'AUTH_DOMAIN', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID']) {
        vi.stubEnv(`VITE_FIREBASE_${key}`, 'demo');
    }
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-sequence');
    vi.stubEnv('VITE_USE_FIREBASE_EMULATOR', 'true');
});

import { auth, db } from '../src/lib/firebase/config';
import * as service from '../src/services/game';
import { calculateBotMove } from '../src/game/bot';
import { getPairs, toBoardState } from '../src/game/engine';
import type { FirestoreGame } from '../src/types/firebase';

// One signed-in browser: "me" is the real user, "bob" is written on their behalf like a bot would be
let me: string;
const read = async (roomId: string) => (await getDoc(doc(db, 'games', roomId))).data() as FirestoreGame;
const asNewUser = async () => { await signOut(auth); return (await signInAnonymously(auth)).user.uid; };

beforeAll(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with: npm run test:emulator');
});
beforeEach(async () => { me = await asNewUser(); });

const startedGame = async () => {
    const roomId = await service.createGame(me, 'Me', 2);
    const second = await asNewUser();
    await service.joinGame(roomId, second, 'Second');
    await service.startGame(roomId);
    return { roomId, second };
};

it('stores the password only as a hash and checks it on join', async () => {
    const roomId = await service.createGame(me, 'Me', 2, true, 'segredo');
    const stored = await read(roomId);
    expect(JSON.stringify(stored)).not.toContain('segredo');
    const guest = await asNewUser();
    await expect(service.joinGame(roomId, guest, 'Guest', 'errada')).rejects.toThrow('Invalid Password');
    await expect(service.joinGame(roomId, guest, 'Guest')).rejects.toThrow('Invalid Password');
    await service.joinGame(roomId, guest, 'Guest', 'segredo');
    expect(Object.keys((await read(roomId)).players)).toHaveLength(2);
});

it('never lets a room go over its limit', async () => {
    const roomId = await service.createGame(me, 'Me', 2);
    const guest = await asNewUser();
    await service.joinGame(roomId, guest, 'Guest');
    await asNewUser().then(uid => expect(service.joinGame(roomId, uid, 'Late')).rejects.toThrow('Room is full'));
});

it('plays a bot turn once even when several browsers try together', async () => {
    const { roomId } = await startedGame();
    const before = await read(roomId);
    await Promise.all(Array.from({ length: 4 }, () =>
        service.playTurnFor(roomId, before.currentTurn!, before.turnStartedAt)));
    const after = await read(roomId);
    expect((after.board as string[]).filter(Boolean)).toHaveLength(1);
    expect(after.discardPile).toHaveLength(1);
    expect(after.currentTurn).not.toBe(before.currentTurn);
});

it('accepts only one of two simultaneous moves by the same player', async () => {
    const { roomId } = await startedGame();
    const game = await read(roomId);
    const uid = game.currentTurn!;
    const move = calculateBotMove(toBoardState(game.board), { team: 'red', hand: game.players[uid].hand! })!;
    const play = () => service.makeMove(roomId, uid, move.row, move.col, move.card);
    const results = await Promise.allSettled([play(), play()]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
});

it('finishes a game, returns to the waiting room and plays again keeping the wins', async () => {
    const { roomId } = await startedGame();
    let game = await read(roomId);
    for (let i = 0; i < 400 && game.status === 'playing'; i++) {
        await service.playTurnFor(roomId, game.currentTurn!, game.turnStartedAt);
        game = await read(roomId);
    }
    expect(game.status).toBe('finished');
    expect(game.winningSequence!.length).toBeGreaterThanOrEqual(5);
    const { wins } = game;
    expect(Object.values(wins!)).toEqual([1]);

    // Both players may press the button; a third person can fill a free seat later
    await Promise.all([service.returnToLobby(roomId), service.returnToLobby(roomId)]);
    game = await read(roomId);
    expect(game).toMatchObject({ status: 'waiting', wins, deck: [] });
    expect(Object.values(game.players).map(p => p.hand)).toEqual([undefined, undefined]);

    await service.startGame(roomId);
    game = await read(roomId);
    expect(game).toMatchObject({ status: 'playing', discardPile: [], wins });
    expect(game.winnerTeam).toBeUndefined();
    await service.returnToLobby(roomId); // Ignored while a game is in progress
    expect((await read(roomId)).status).toBe('playing');
});

it('keeps the game going when the host leaves in the middle', async () => {
    const { roomId, second } = await startedGame();
    await service.leaveGame(roomId, me);
    const game = await read(roomId);
    expect(game.players[me]).toMatchObject({ isBot: true, status: 'offline', isHost: false });
    expect(game.players[second].isHost).toBe(true);
});

it('hands screens no password and no ghosts', async () => {
    const roomId = await service.createGame(me, 'Me', 2, true, 'segredo');
    await updateDoc(doc(db, 'games', roomId), { 'players.ghost.status': 'offline' });
    const game = await new Promise<FirestoreGame>(resolve => {
        const stop = service.subscribeToGame(roomId, g => { if (g?.players[me]) { setTimeout(() => stop()); resolve(g); } });
    });
    expect(Object.keys(game.players)).toEqual([me]);
    expect(game.passwordHash).toBeUndefined();
    expect(game.board).toHaveLength(10);
});

it('draft rules keep outsiders from changing or deleting a game', async () => {
    const { roomId } = await startedGame();
    await asNewUser();
    await expect(updateDoc(doc(db, 'games', roomId), { status: 'finished' })).rejects.toThrow();
    await expect(deleteDoc(doc(db, 'games', roomId))).rejects.toThrow();
    await expect(setDoc(doc(db, 'games', 'OTHER1'), { roomId: 'OTHER1', status: 'waiting', players: { x: {} } })).rejects.toThrow();
});

it('shows the pairs in the waiting room and keeps them when one person is replaced', async () => {
    const roomId = await service.createGame(me, 'Me', 4);
    const join = async (name: string) => {
        const uid = await asNewUser();
        await service.joinGame(roomId, uid, name);
        return uid;
    };
    await join('Two');
    await join('Three');
    expect(getPairs(await read(roomId))).toBeNull();
    const fourth = await join('Four');
    const before = await read(roomId);
    expect(getPairs(before)).not.toBeNull();

    await service.leaveGame(roomId, fourth);
    expect(getPairs(await read(roomId))).toBeNull();
    const fifth = await join('Five');
    const after = await read(roomId);
    expect(after.players[fifth].color).toBe(before.players[fourth].color);

    await service.startGame(roomId);
    const started = await read(roomId);
    for (const uid of Object.keys(after.players)) {
        expect(started.players[uid].color).toBe(after.players[uid].color);
    }
});

it('keeps the hardcore choice from the room to the match, and leaves it off by default', async () => {
    const plain = await service.createGame(me, 'Me', 2);
    expect((await read(plain)).hardcore).toBe(false);

    const roomId = await service.createGame(me, 'Me', 2, false, undefined, 60, true);
    await service.joinGame(roomId, await asNewUser(), 'Two');
    await service.startGame(roomId);
    const game = await read(roomId);
    expect(game).toMatchObject({ status: 'playing', hardcore: true, turnSeconds: 60 });
    await expect(updateDoc(doc(db, 'games', roomId), { hardcore: false })).rejects.toThrow();
});
