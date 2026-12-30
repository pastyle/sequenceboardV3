import type { FirestoreGame, FirestorePlayer, Move, Position } from '../types/firebase';
import type { BoardState, Team } from '../types/game.types';
import { BOARD_MATRIX } from './constants';
import { createDeck, shuffle } from './deck';
import { isValidMove } from './rules';
import { checkWin } from './sequence';

/**
 * Pure game transitions. Nothing here touches Firebase: the service reads the
 * game inside a transaction, calls these functions and stores the result.
 */

export class GameRuleError extends Error {}

const TEAM_COLORS: Record<number, Team> = { 1: 'red', 2: 'blue', 3: 'green' };
const TEAM_NUMBERS: Record<Team, number> = { red: 1, blue: 2, green: 3 };

export const teamFromNumber = (team: number): Team => TEAM_COLORS[team];

export interface TurnUpdate {
    board?: string[];
    deck: string[];
    discardPile: string[];
    hand: string[];
    currentTurn: string;
    turnStartedAt: number;
    lastMove?: Move;
    winnerTeam?: number;
    winningSequence?: Position[];
    status?: 'finished';
    wins?: Record<string, number>;
    teamWins?: FirestoreGame['teamWins'];
}

/** A write to a player who already left can leave an entry without a name. Those are not players. */
export const isRealPlayer = (player: FirestorePlayer | undefined): player is FirestorePlayer =>
    !!player && !!player.name;

export const realPlayers = (game: Pick<FirestoreGame, 'players'>): Record<string, FirestorePlayer> =>
    Object.fromEntries(Object.entries(game.players || {}).filter(([, p]) => isRealPlayer(p)));

/** The people in the room, without the bots the host added. */
export const humanPlayers = (game: Pick<FirestoreGame, 'players'>): FirestorePlayer[] =>
    Object.values(realPlayers(game)).filter(p => !p.cpu);

/** A bot for a free seat of the waiting room. */
export const planBot = (game: FirestoreGame, now: number): FirestorePlayer => {
    const players = realPlayers(game);
    if (game.status !== 'waiting') throw new GameRuleError('Game already started');
    if (Object.keys(players).length >= game.maxPlayers) throw new GameRuleError('Room is full');
    let n = 1;
    while (players[`bot-${n}`]) n++;
    // Offline and isBot is how a seat played by a bot already looks to every browser
    return { uid: `bot-${n}`, name: `Bot ${n}`, isHost: false, status: 'offline', lastSeen: now, isBot: true, cpu: true };
};

/** Builds the board used by the rules. Accepts the flat (database) and 10x10 (memory) formats. */
export const toBoardState = (board: FirestoreGame['board']): BoardState => {
    const flat = (board as (string | number | string[])[]).flat().map(String);
    return BOARD_MATRIX.map((row, r) =>
        row.map((card, c) => ({
            card,
            owner: (flat[r * 10 + c] || null) as Team | null,
            isLocked: false
        }))
    );
};

const toFlat = (board: BoardState): string[] => board.flat().map(cell => cell.owner ?? '');

export const getTurnOrder = (game: FirestoreGame): string[] => {
    const players = realPlayers(game);
    return (game.turnOrder || Object.keys(players).sort()).filter(uid => players[uid]);
};

/** Next player still in the game, even if `uid` itself is no longer there. */
export const nextTurnUid = (game: FirestoreGame, uid: string | undefined): string => {
    const players = realPlayers(game);
    const order = game.turnOrder || Object.keys(players).sort();
    const start = uid ? order.indexOf(uid) : -1;
    for (let i = 1; i <= order.length; i++) {
        const candidate = order[(start + i) % order.length];
        if (players[candidate]) return candidate;
    }
    throw new GameRuleError('No players left');
};

// turnStartedAt also identifies the turn, so two turns in a row never share it
const nextTurnStart = (game: FirestoreGame, now: number) => (now === game.turnStartedAt ? now + 1 : now);

const assertTurn = (game: FirestoreGame, uid: string, turnId?: number) => {
    if (game.status !== 'playing' || game.winnerTeam) throw new GameRuleError('Game is not in progress');
    if (game.currentTurn !== uid) throw new GameRuleError('Not this player\'s turn');
    if (turnId !== undefined && game.turnStartedAt !== turnId) throw new GameRuleError('Turn already played');
    if (!isRealPlayer(game.players[uid])) throw new GameRuleError('Player not in game');
};

/** Moves a card from the hand to the discard pile and draws a replacement. */
const swapCard = (game: FirestoreGame, hand: string[], card: string) => {
    const newHand = [...hand];
    newHand.splice(newHand.indexOf(card), 1);
    let deck = [...game.deck];
    let discardPile = [...(game.discardPile || []), card];
    if (deck.length === 0) {
        deck = shuffle(discardPile);
        discardPile = [];
    }
    newHand.push(deck.pop()!);
    return { hand: newHand, deck, discardPile };
};

export const playerTeam = (player: FirestorePlayer): Team => (player.color || 'red') as Team;

export const applyMove = (
    game: FirestoreGame,
    uid: string,
    move: { row: number; col: number; card: string },
    now: number,
    turnId?: number
): TurnUpdate => {
    assertTurn(game, uid, turnId);
    const { row, col, card } = move;
    const player = game.players[uid];
    const team = playerTeam(player);
    const hand = player.hand || [];
    if (!hand.includes(card)) throw new GameRuleError('Card not in hand');

    const board = toBoardState(game.board);
    const { isValid, type } = isValidMove(card, row, col, board, team);
    if (!isValid || !type) throw new GameRuleError('Invalid move');

    const removed = type === 'remove' ? board[row][col].owner : null;
    board[row][col].owner = type === 'place' ? team : null;

    const update: TurnUpdate = {
        board: toFlat(board),
        ...swapCard(game, hand, card),
        currentTurn: nextTurnUid(game, uid),
        turnStartedAt: nextTurnStart(game, now),
        lastMove: {
            playerId: uid,
            card,
            position: { r: row, c: col },
            type,
            timestamp: now,
            ...(removed && { removedTeam: TEAM_NUMBERS[removed] })
        }
    };

    if (type === 'place') {
        const { isWin, sequence } = checkWin(board, { row, col }, team);
        if (isWin) {
            update.winnerTeam = TEAM_NUMBERS[team];
            update.winningSequence = sequence.map(({ row: r, col: c }) => ({ r, c }));
            update.status = 'finished';
            const winners = Object.entries(realPlayers(game)).filter(([, p]) => playerTeam(p) === team);
            if (getTurnOrder(game).length === 4) {
                const color = team as 'red' | 'blue';
                update.teamWins = { ...game.teamWins, [color]: (game.teamWins?.[color] ?? 0) + 1 };
            } else {
                update.wins = { ...game.wins };
                for (const [winnerUid] of winners) update.wins[winnerUid] = (update.wins[winnerUid] ?? 0) + 1;
            }
        }
    }
    return update;
};

const hasValidMove = (card: string, board: BoardState, team: Team) =>
    board.some((cells, r) => cells.some((_, c) => isValidMove(card, r, c, board, team).isValid));

/** Trades a card and passes the turn. Only allowed when no card in the hand can be played. */
export const applyDiscard = (
    game: FirestoreGame,
    uid: string,
    card: string | undefined,
    now: number,
    turnId?: number
): TurnUpdate => {
    assertTurn(game, uid, turnId);
    const player = game.players[uid];
    const hand = player.hand || [];
    const board = toBoardState(game.board);
    if (hand.some(c => hasValidMove(c, board, playerTeam(player)))) {
        throw new GameRuleError('Player still has a valid move');
    }

    const turn = { currentTurn: nextTurnUid(game, uid), turnStartedAt: nextTurnStart(game, now) };
    if (hand.length === 0) {
        return { hand, deck: game.deck, discardPile: game.discardPile || [], ...turn };
    }
    if (!card || !hand.includes(card)) throw new GameRuleError('Card not in hand');
    return { ...swapCard(game, hand, card), ...turn };
};

/**
 * Teams for a room with four players, or null with fewer. When only one seat
 * changed hands the other three stay where they are; otherwise it is a new draw.
 */
export const planPairs = (game: FirestoreGame): { teams: Record<string, number>; redrawn: boolean } | null => {
    const players = realPlayers(game);
    const uids = Object.keys(players);
    if (uids.length !== 4) return null;

    const inTeam = (team: number) => uids.filter(uid => players[uid].team === team);
    const red = inTeam(1);
    const blue = inTeam(2);
    const redrawn = red.length + blue.length < 3 || red.length > 2 || blue.length > 2;
    if (redrawn) {
        return { teams: Object.fromEntries(shuffle(uids).map((uid, i) => [uid, (i % 2) + 1])), redrawn };
    }
    const openTeam = red.length < 2 ? 1 : 2;
    return {
        teams: Object.fromEntries(uids.map(uid => [uid, red.includes(uid) ? 1 : blue.includes(uid) ? 2 : openTeam])),
        redrawn
    };
};

/** The two pairs of a four-player room, for the screens. Null when the room is not playing in pairs. */
export const getPairs = (game: FirestoreGame): { red: FirestorePlayer[]; blue: FirestorePlayer[] } | null => {
    const players = Object.values(realPlayers(game));
    const red = players.filter(p => p.color === 'red');
    const blue = players.filter(p => p.color === 'blue');
    return players.length === 4 && red.length === 2 && blue.length === 2 ? { red, blue } : null;
};

export interface GameStart {
    newPairs: boolean; // Four players in freshly drawn teams: the team score starts over
    turnOrder: string[];
    deck: string[];
    players: Record<string, { team: number; color: Team; hand: string[] }>;
}

/** Assigns teams (keeping them on a rematch when still balanced), turn order and hands. */
export const planStart = (game: FirestoreGame): GameStart => {
    const players = realPlayers(game);
    const uids = Object.keys(players);
    const count = uids.length;
    if (count < 2 || count > 4) throw new GameRuleError(`Invalid player count: ${count}`);

    const teamCount = count === 3 ? 3 : 2;
    const pairs = planPairs(game);
    const byTeam: string[][] = Array.from({ length: teamCount }, (_, i) =>
        uids.filter(uid => pairs ? pairs.teams[uid] === i + 1 : players[uid].color && players[uid].team === i + 1)
    );
    const teams = byTeam.every(members => members.length === count / teamCount)
        ? byTeam.map(shuffle)
        : shuffle(uids).map(uid => [uid]);

    // Alternate teams: red, blue, (green), red, blue...
    const turnOrder = Array.from({ length: count }, (_, i) => teams[i % teamCount][Math.floor(i / teamCount)]);
    const deck = createDeck();
    const handSize = count <= 3 ? 7 : 6;

    return {
        newPairs: !!pairs?.redrawn,
        turnOrder,
        players: Object.fromEntries(turnOrder.map((uid, i) => {
            const team = (i % teamCount) + 1;
            return [uid, { team, color: teamFromNumber(team), hand: deck.splice(0, handSize) }];
        })),
        deck
    };
};

/** Who should become host, or null when the current host is fine. */
export const pickNewHost = (game: FirestoreGame): string | null => {
    const players = realPlayers(game);
    const isGone = (p: FirestorePlayer) => p.status === 'offline' && !!p.isBot;
    const host = Object.values(players).find(p => p.isHost);
    if (host && !isGone(host)) return null;
    const candidates = [...new Set([...getTurnOrder(game), ...Object.keys(players)])].filter(uid => !players[uid].cpu);
    const next = candidates.find(uid => players[uid].status === 'online' && !players[uid].isBot);
    return next ?? (host ? null : candidates[0] ?? null);
};
