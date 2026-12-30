import { describe, expect, it } from 'vitest';
import type { FirestoreGame, FirestorePlayer } from '../types/firebase';
import { applyDiscard, applyMove, nextTurnUid, pickNewHost, planBot, planPairs, planStart, toBoardState } from './engine';
import { calculateBotMove } from './bot';
import { planMonitorActions, type MonitorClock } from './monitor';
import { hasAnyValidMove } from '../utils/move-detection';

const NOW = 1_000_000;

const player = (uid: string, extra: Partial<FirestorePlayer> = {}): FirestorePlayer => ({
    uid, name: uid, isHost: uid === 'a', status: 'online', lastSeen: NOW, ...extra
});

const makeGame = (extra: Partial<FirestoreGame> = {}): FirestoreGame => ({
    roomId: 'ROOM', status: 'playing', maxPlayers: 2, createdAt: 0, currentPlayerIndex: 0, winner: null,
    players: {
        a: player('a', { team: 1, color: 'red', hand: ['2♠', 'J♣', 'J♠'] }),
        b: player('b', { team: 2, color: 'blue', hand: ['3♠', 'J♦', 'J♥'] })
    },
    turnOrder: ['a', 'b'], currentTurn: 'a', turnStartedAt: 5,
    board: Array(100).fill(''), deck: ['K♠', 'A♠'], discardPile: [],
    ...extra
});

const boardWith = (cells: Record<number, string>, fill = ''): string[] =>
    Array.from({ length: 100 }, (_, i) => cells[i] ?? fill);

describe('moves', () => {
    it('places a marker, draws a card and passes the turn', () => {
        const result = applyMove(makeGame(), 'a', { row: 0, col: 1, card: '2♠' }, NOW);
        expect(result.board![1]).toBe('red');
        expect(result.hand).toEqual(['J♣', 'J♠', 'A♠']);
        expect(result.discardPile).toEqual(['2♠']);
        expect(result.currentTurn).toBe('b');
        expect(result.winnerTeam).toBeUndefined();
    });

    it('refuses moves out of turn, stale turns, wrong cells and cards not in hand', () => {
        const game = makeGame();
        expect(() => applyMove(game, 'b', { row: 0, col: 2, card: '3♠' }, NOW)).toThrow('turn');
        expect(() => applyMove(game, 'a', { row: 0, col: 1, card: '2♠' }, NOW, 4)).toThrow('already played');
        expect(() => applyMove(game, 'a', { row: 5, col: 5, card: '2♠' }, NOW)).toThrow('Invalid move');
        expect(() => applyMove(game, 'a', { row: 0, col: 2, card: '3♠' }, NOW)).toThrow('Card not in hand');
        expect(() => applyMove({ ...game, status: 'finished' }, 'a', { row: 0, col: 1, card: '2♠' }, NOW)).toThrow('progress');
    });

    it('removes only opponent markers and reports who lost one', () => {
        const game = makeGame({ board: boardWith({ 11: 'blue', 12: 'red' }) });
        const result = applyMove(game, 'a', { row: 1, col: 1, card: 'J♠' }, NOW);
        expect(result.board![11]).toBe('');
        expect(result.lastMove).toMatchObject({ type: 'remove', removedTeam: 2, timestamp: NOW });
        expect(() => applyMove(game, 'a', { row: 1, col: 2, card: 'J♠' }, NOW)).toThrow('Invalid move');
    });

    it('reshuffles the discard pile when the deck is empty', () => {
        const result = applyMove(makeGame({ deck: [], discardPile: ['4♠'] }), 'a', { row: 0, col: 1, card: '2♠' }, NOW);
        expect(result.hand).toHaveLength(3);
        expect(result.deck).toHaveLength(1);
        expect(result.discardPile).toEqual([]);
    });
});

describe('winning', () => {
    const oneAway = boardWith({ 11: 'red', 12: 'red', 13: 'red', 14: 'red' });

    it('ends on the first sequence and counts the win for the player', () => {
        const game = makeGame({ board: oneAway, wins: { a: 2, b: 1 } });
        const result = applyMove(game, 'a', { row: 1, col: 5, card: 'J♣' }, NOW);
        expect(result).toMatchObject({ winnerTeam: 1, status: 'finished', wins: { a: 3, b: 1 } });
        expect(result.teamWins).toBeUndefined();
        expect(result.winningSequence).toHaveLength(5);
    });

    it('counts the win for the team with four players', () => {
        const game = makeGame({ board: oneAway, teamWins: { blue: 2 }, turnOrder: ['a', 'b', 'c', 'd'] });
        game.players.c = player('c', { team: 1, color: 'red' });
        game.players.d = player('d', { team: 2, color: 'blue' });
        const result = applyMove(game, 'a', { row: 1, col: 5, card: 'J♣' }, NOW);
        expect(result.teamWins).toEqual({ red: 1, blue: 2 });
        expect(result.wins).toBeUndefined();
    });
});

describe('pairs', () => {
    const room = (teams: Record<string, number | undefined>) => makeGame({
        status: 'waiting',
        players: Object.fromEntries(Object.entries(teams).map(([uid, team]) =>
            [uid, player(uid, team ? { team, color: ['', 'red', 'blue', 'green'][team] } : {})]))
    });

    it('only exist with four players', () => {
        expect(planPairs(room({ a: 1, b: 2, c: 1 }))).toBeNull();
        const drawn = planPairs(room({ a: undefined, b: undefined, c: undefined, d: undefined }))!;
        expect(drawn.redrawn).toBe(true);
        expect(Object.values(drawn.teams).sort()).toEqual([1, 1, 2, 2]);
    });

    it('give a newcomer the free seat and move nobody else', () => {
        expect(planPairs(room({ a: 1, b: 2, c: 1, e: undefined })))
            .toEqual({ teams: { a: 1, b: 2, c: 1, e: 2 }, redrawn: false });
        // Coming from a three-player game there were no pairs to keep
        expect(planPairs(room({ a: 1, b: 2, c: 3, e: undefined }))!.redrawn).toBe(true);
    });

    it('survive a rematch, with teams taking turns', () => {
        const start = planStart(room({ a: 1, b: 1, c: 2, d: 2 }));
        expect(start.newPairs).toBe(false);
        expect(['a', 'b', 'c', 'd'].map(uid => start.players[uid].team)).toEqual([1, 1, 2, 2]);
        expect(start.turnOrder.map(uid => start.players[uid].team)).toEqual([1, 2, 1, 2]);
    });
});

describe('players without a move', () => {
    // Everything taken by red: b cannot place 3♠, but could remove with a one-eyed jack
    const full = boardWith({}, 'red');

    it('lets a stuck player trade a card, and only then', () => {
        const game = makeGame({ board: full, currentTurn: 'b' });
        expect(() => applyDiscard(game, 'b', '3♠', NOW)).toThrow('valid move');
        game.players.b.hand = ['3♠', '4♠'];
        const result = applyDiscard(game, 'b', '3♠', NOW);
        expect(result.hand).toEqual(['4♠', 'A♠']);
        expect(result.currentTurn).toBe('a');
    });

    it('bot finds a move exactly when a human could', () => {
        const onlyCorner = [...full];
        onlyCorner[0] = '';
        const hand = ['3♠'];
        for (const board of [full, onlyCorner].map(b => toBoardState(b))) {
            const move = calculateBotMove(board, { team: 'blue', hand });
            expect(!!move).toBe(hasAnyValidMove({ id: 1, name: 'b', team: 'blue', hand }, board));
        }
    });

    it('skips players who left', () => {
        const game = makeGame({ turnOrder: ['a', 'gone', 'b'], currentTurn: 'gone' });
        expect(nextTurnUid(game, 'a')).toBe('b');
        expect(nextTurnUid(game, 'gone')).toBe('b');
    });
});

describe('start', () => {
    it.each([2, 3, 4])('deals and alternates teams for %i players', (count) => {
        const players = Object.fromEntries('abcd'.slice(0, count).split('').map(u => [u, player(u)]));
        const start = planStart(makeGame({ players }));
        expect(start.turnOrder.map(u => start.players[u].team)).toEqual(count === 3 ? [1, 2, 3] : [1, 2, 1, 2].slice(0, count));
        const hands = Object.values(start.players).flatMap(p => p.hand);
        expect(hands).toHaveLength(count * (count === 4 ? 6 : 7));
        expect(hands.length + start.deck.length).toBe(104);
    });

    it('ignores ghost players without a name', () => {
        const game = makeGame();
        game.players.ghost = { status: 'offline' } as FirestorePlayer;
        expect(planStart(game).turnOrder.sort()).toEqual(['a', 'b']);
    });
});

describe('bots added by the host', () => {
    const room = () => {
        const game = makeGame({ status: 'waiting', maxPlayers: 3 });
        delete game.players.b;
        for (let i = 0; i < 2; i++) { const bot = planBot(game, NOW); game.players[bot.uid] = bot; }
        return game;
    };

    it('take free seats only, and only before the match', () => {
        const game = room();
        expect(Object.keys(game.players)).toEqual(['a', 'bot-1', 'bot-2']);
        expect(() => planBot(game, NOW)).toThrow('full');
        delete game.players['bot-1'];
        expect(planBot(game, NOW).uid).toBe('bot-1');
        expect(() => planBot({ ...game, status: 'playing' }, NOW)).toThrow('started');
    });

    it('are never dropped from the room nor made host', () => {
        const game = room();
        const clock: MonitorClock = {};
        for (let s = 0; s <= 90; s++) {
            game.players.a.lastSeen = NOW + s;
            expect(planMonitorActions(game, 'a', NOW + s * 1000, clock)).toEqual([]);
        }
        game.players.a = { ...game.players.a, status: 'offline', isBot: true };
        expect(pickNewHost(game)).toBeNull();
        delete game.players.a;
        expect(pickNewHost(game)).toBeNull();
    });

    it('play soon, and a person alone with them also has a time limit', () => {
        const turn = (currentTurn: string, seconds: number, extra: Partial<FirestorePlayer> = {}) => {
            const game = makeGame({ players: { ...room().players, b: player('b', extra) }, currentTurn });
            const clock: MonitorClock = {};
            let actions = planMonitorActions(game, 'a', NOW, clock);
            for (let s = 1; s <= seconds; s++) {
                game.players.b.lastSeen = NOW + s;
                actions = planMonitorActions(game, 'a', NOW + s * 1000, clock);
            }
            return actions.map(x => x.type);
        };
        expect(turn('bot-1', 3)).toContain('playTurn');
        expect(turn('a', 40)).not.toContain('playTurn'); // b is there and plays for a
        expect(turn('a', 25, { status: 'offline', isBot: true })).not.toContain('playTurn');
        expect(turn('a', 40, { status: 'offline', isBot: true })).toContain('playTurn');
    });
});

describe('monitor', () => {
    const run = (game: FirestoreGame, seconds: number, clock: MonitorClock = {}) => {
        let actions = planMonitorActions(game, 'a', NOW, clock);
        for (let s = 1; s <= seconds; s++) actions = planMonitorActions(game, 'a', NOW + s * 1000, clock);
        return actions.map(x => x.type);
    };

    it('plays for idle players and bots, never for a player who still has time', () => {
        const game = makeGame({ currentTurn: 'b' });
        expect(run(game, 10)).toEqual([]);
        expect(run(game, 46)).toContain('playTurn');
        game.players.b = { ...game.players.b, isBot: true, status: 'offline' };
        expect(run(game, 3)).toEqual(['playTurn']);
        expect(run(game, 600)).toContain('playTurn'); // No time limit after which the game stalls
    });

    it('gives each turn the time chosen for the room, 30 seconds in older rooms', () => {
        [undefined, 30, 60].forEach(turnSeconds => {
            const game = makeGame({ currentTurn: 'b', ...(turnSeconds && { turnSeconds }) });
            const limit = turnSeconds ?? 30;
            game.players.b.lastSeen = NOW;
            expect(run(game, limit)).not.toContain('playTurn');
            expect(run(game, limit + 4)).toContain('playTurn');
        });
    });

    it('keeps the seat during a game and frees it in the waiting room', () => {
        const players = { a: player('a'), b: player('b', { status: 'offline' }) };
        expect(run(makeGame({ players }), 70)).toEqual(['enableBot']);
        expect(run(makeGame({ players, status: 'waiting', currentTurn: '' }), 70)).toEqual(['remove']);
    });

    it('does not trust the clock of other computers', () => {
        const players = { a: player('a'), b: player('b', { lastSeen: NOW - 3_600_000 }) };
        expect(run(makeGame({ players }), 5)).toEqual([]);
    });

    it('notices a real drop in seconds, but not after this computer was asleep', () => {
        const game = makeGame();
        expect(run(game, 15)).toEqual([]);
        expect(run(game, 16)).toEqual(['offline']);

        const clock: MonitorClock = {};
        run(game, 3, clock);
        const awake = NOW + 3_600_000;
        expect(planMonitorActions(game, 'a', awake, clock)).toEqual([]);
        expect(planMonitorActions(game, 'a', awake + 5000, clock)).toEqual([]);
    });

    it('unblocks a turn that belongs to nobody', () => {
        expect(run(makeGame({ currentTurn: 'gone' }), 1)).toEqual(['skipMissingTurn']);
    });

    it('hands the room over only when the host is gone', () => {
        const game = makeGame();
        expect(pickNewHost(game)).toBeNull();
        game.players.a = { ...game.players.a, status: 'offline', isBot: true };
        expect(pickNewHost(game)).toBe('b');
    });
});

it('bots always finish a full game', () => {
    for (let round = 0; round < 40; round++) {
        const count = 2 + (round % 3);
        const uids = 'abcd'.slice(0, count).split('');
        let game = makeGame({ players: Object.fromEntries(uids.map(u => [u, player(u)])) });
        const start = planStart(game);
        uids.forEach(u => Object.assign(game.players[u], start.players[u]));
        game = { ...game, deck: start.deck, turnOrder: start.turnOrder, currentTurn: start.turnOrder[0] };
        let turns = 0;
        while (game.status === 'playing' && turns++ < 2000) {
            const uid = game.currentTurn!;
            const { hand, color } = game.players[uid];
            const move = calculateBotMove(toBoardState(game.board), { team: color as 'red', hand: hand! });
            const { hand: newHand, ...rest } = move
                ? applyMove(game, uid, move, NOW + turns)
                : applyDiscard(game, uid, hand![0], NOW + turns);
            game = { ...game, ...rest, players: { ...game.players, [uid]: { ...game.players[uid], hand: newHand } } };
            const cards = Object.values(game.players).flatMap(p => p.hand!).length + game.deck.length + game.discardPile.length;
            expect(cards).toBe(104);
        }
        expect(game.status).toBe('finished');
    }
});
