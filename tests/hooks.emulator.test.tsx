// @vitest-environment jsdom
// Drives the hooks the screens use against the local emulator: npm run test:emulator
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { signInAnonymously, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';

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
import { useGameConnection } from '../src/hooks/useGameConnection';
import { useGameState } from '../src/hooks/useGameState';
import type { FirestoreGame } from '../src/types/firebase';

const read = async (roomId: string) => (await getDoc(doc(db, 'games', roomId))).data() as FirestoreGame;
const asNewUser = async () => { await signOut(auth); return (await signInAnonymously(auth)).user.uid; };
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const openRoom = (roomId: string, uid: string) => renderHook(() => {
    const connection = useGameConnection(roomId);
    return { connection, play: useGameState(connection.game, uid) };
});

beforeAll(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with: npm run test:emulator');
});
afterEach(cleanup);

it('stays loading until the room arrives, so a refresh does not look like a missing room', async () => {
    const me = await asNewUser();
    const roomId = await service.createGame(me, 'Me', 2);
    const { result } = openRoom(roomId, me);
    expect(result.current.connection).toMatchObject({ loading: true, game: null });
    await waitFor(() => expect(result.current.connection.loading).toBe(false));
    expect(result.current.connection.game?.roomId).toBe(roomId);
});

it('leaves no ghost behind: not when leaving, not when only watching', async () => {
    const host = await asNewUser();
    const roomId = await service.createGame(host, 'Host', 3);

    const guest = await asNewUser();
    const watching = openRoom(roomId, guest);
    await waitFor(() => expect(watching.result.current.connection.game).not.toBeNull());
    await pause(300);
    watching.unmount();
    await pause(300);
    expect(Object.keys((await read(roomId)).players)).toEqual([host]);

    await service.joinGame(roomId, guest, 'Guest');
    const inside = openRoom(roomId, guest);
    await waitFor(() => expect(inside.result.current.connection.game?.players[guest]).toBeDefined());
    await act(() => inside.result.current.connection.leaveGame(roomId, guest));
    inside.unmount();
    await pause(300);
    expect(Object.keys((await read(roomId)).players)).toEqual([host]);
});

it('plays a card through the screen handlers', async () => {
    const first = await asNewUser();
    const roomId = await service.createGame(first, 'First', 2);
    const me = await asNewUser();
    await service.joinGame(roomId, me, 'Me');
    await service.startGame(roomId);
    let game = await read(roomId);
    if (game.currentTurn !== me) await service.playTurnFor(roomId, game.currentTurn!, game.turnStartedAt);

    const { result } = openRoom(roomId, me);
    await waitFor(() => expect(result.current.play.isMyTurn).toBe(true));
    await waitFor(() => expect(result.current.play.localPlayer?.hand).toHaveLength(7));
    const { state, localPlayer } = result.current.play;
    const move = calculateBotMove(state.board, localPlayer!)!;
    act(() => result.current.play.handleCardClick(localPlayer!.hand.indexOf(move.card)));
    await act(() => result.current.play.handleBoardClick(move.row, move.col));

    await waitFor(() => expect(result.current.play.isMyTurn).toBe(false));
    expect(result.current.play.state.selectedCardIndex).toBe(-1);
    game = await read(roomId);
    expect(game.lastMove).toMatchObject({ playerId: me, card: move.card });
});

it('plays for a player who left, on its own', async () => {
    const other = await asNewUser();
    const roomId = await service.createGame(other, 'Other', 2);
    const me = await asNewUser();
    await service.joinGame(roomId, me, 'Me');
    await service.startGame(roomId);
    let game = await read(roomId);
    if (game.currentTurn === me) await service.playTurnFor(roomId, me, game.turnStartedAt);
    await service.leaveGame(roomId, other);

    const { result } = openRoom(roomId, me);
    await waitFor(() => expect(result.current.play.isMyTurn).toBe(true), { timeout: 8000 });
    game = await read(roomId);
    expect(game.lastMove?.playerId).toBe(other);
    expect(game.players[me].isHost).toBe(true);
}, 12000);
