import {
    collection,
    doc,
    setDoc,
    getDoc,
    updateDoc,
    onSnapshot,
    deleteField,
    query,
    where,
    getDocs,
    limit,
    deleteDoc,
    runTransaction
} from 'firebase/firestore';
import { db, isEmulator } from '../lib/firebase/config';
import type { FirestoreGame, GameStatus, FirestorePlayer } from '../types/firebase';
import { ABANDONED_ROOM_MS, DEFAULT_TURN_SECONDS } from '../game/config';
import { calculateBotMove } from '../game/bot';
import {
    applyDiscard, applyMove, GameRuleError, humanPlayers, isRealPlayer, nextTurnUid, pickNewHost, planBot, planPairs, planStart, teamFromNumber,
    playerTeam, realPlayers, toBoardState, type TurnUpdate
} from '../game/engine';
import { checkPassword, hashPassword } from './password';

const GAMES_COLLECTION = 'games';

const gameDoc = (roomId: string) => doc(db, GAMES_COLLECTION, roomId);

/**
 * Reads the game and writes the result as one step. If someone else changes the
 * game in between, Firestore runs `change` again with the fresh data.
 */
const updateGame = (
    roomId: string,
    change: (game: FirestoreGame) => object | null
): Promise<void> =>
    runTransaction(db, async (tx) => {
        const ref = gameDoc(roomId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Game not found');
        const updates = change(snap.data() as FirestoreGame);
        if (updates) tx.update(ref, { ...updates });
    });

/** Prepares a stored game for the screens: 10x10 board, no nameless players, no password. */
const toClientGame = (id: string, data: FirestoreGame): FirestoreGame => {
    const game: FirestoreGame = {
        ...data,
        id,
        players: realPlayers(data),
        board: Array.isArray(data.board) ? flatToBoard(data.board as string[]) : [],
        discardPile: data.discardPile || []
    };
    delete game.password;
    delete game.passwordHash;
    delete game.passwordSalt;
    return game;
};

// Helper to generate a 6-character room code
export const generateRoomCode = (): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
};

// Check if a room code already exists to avoid collisions
const isRoomCodeAvailable = async (code: string): Promise<boolean> => {
    const q = query(collection(db, GAMES_COLLECTION), where('roomId', '==', code));
    const snapshot = await getDocs(q);
    return snapshot.empty;
};

// Check if a game exists by roomId
export const gameExists = async (roomId: string): Promise<boolean> => {
    try {
        const gameRef = doc(db, GAMES_COLLECTION, roomId);
        const gameSnap = await getDoc(gameRef);
        return gameSnap.exists();
    } catch (error) {
        console.error('Error checking game existence:', error);
        return false;
    }
};

// Get basic room information (exists, isPrivate)
export const getRoomInfo = async (roomId: string): Promise<{ exists: boolean; isPrivate: boolean }> => {
    try {
        const gameRef = doc(db, GAMES_COLLECTION, roomId);
        const gameSnap = await getDoc(gameRef);

        if (!gameSnap.exists()) {
            return { exists: false, isPrivate: false };
        }

        const gameData = gameSnap.data() as FirestoreGame;
        return {
            exists: true,
            isPrivate: gameData.isPrivate || false
        };
    } catch (error) {
        console.error('Error getting room info:', error);
        return { exists: false, isPrivate: false };
    }
};


// Helper to convert 10x10 matrix to flat string array
export const boardToFlat = (board: string[][]): string[] => {
    return board.flat();
};

// Helper to convert flat string array to 10x10 matrix
const flatToBoard = (flat: string[]): string[][] => {
    const board: string[][] = [];
    for (let i = 0; i < 100; i += 10) {
        board.push(flat.slice(i, i + 10));
    }
    return board;
};

// Start: createGame
export const createGame = async (
    hostUid: string,
    hostName: string,
    maxPlayers: number = 2,
    isPrivate: boolean = false,
    password?: string,
    turnSeconds: number = DEFAULT_TURN_SECONDS,
    hardcore: boolean = false
): Promise<string> => {
    let roomId = generateRoomCode();
    let available = await isRoomCodeAvailable(roomId);

    // Simple retry loop for collisions
    while (!available) {
        roomId = generateRoomCode();
        available = await isRoomCodeAvailable(roomId);
    }

    const initialPlayer: FirestorePlayer = {
        uid: hostUid,
        name: hostName,
        isHost: true,
        status: 'online',
        lastSeen: Date.now(),
        // Team and hand will be set later when game starts
    };

    // Note: We store the board as a flat array in Firestore
    const newGameData: Record<string, unknown> = {
        roomId: roomId,
        status: 'waiting',
        maxPlayers: maxPlayers,
        turnSeconds,
        hardcore,
        players: {
            [hostUid]: initialPlayer
        },
        board: Array(100).fill(''), // Flat board in storage
        currentTurn: '',
        deck: [],
        createdAt: Date.now(),
        isPrivate: isPrivate
    };

    if (isPrivate && password) {
        Object.assign(newGameData, await hashPassword(password));
    }

    // We write to document with ID = roomId
    await setDoc(doc(db, GAMES_COLLECTION, roomId), newGameData);

    return roomId;
};

export const startGame = (roomId: string): Promise<void> =>
    updateGame(roomId, (game) => {
        const start = planStart(game);
        const updates: Record<string, unknown> = {
            deck: start.deck,
            discardPile: [],
            status: 'playing',
            turnOrder: start.turnOrder,
            currentTurn: start.turnOrder[0],
            turnStartedAt: Date.now(),
            board: Array(100).fill(''),
            winnerTeam: deleteField(),
            winningSequence: deleteField(),
            lastMove: deleteField()
        };
        if (start.newPairs) updates.teamWins = deleteField();
        Object.entries(start.players).forEach(([uid, { team, color, hand }]) => {
            updates[`players.${uid}.team`] = team;
            updates[`players.${uid}.color`] = color;
            updates[`players.${uid}.hand`] = hand;
        });
        return updates;
    });

/**
 * After a game ends, takes everyone back to the waiting room of the same room.
 * Teams and the win count stay. Seats of players who are gone are freed, so
 * others can join before the next game.
 */
export const returnToLobby = (roomId: string): Promise<void> =>
    updateGame(roomId, (game) => {
        if (game.status !== 'finished') return null; // Someone else already did it
        const updates: Record<string, unknown> = {
            status: 'waiting',
            board: Array(100).fill(''),
            deck: [],
            discardPile: [],
            currentTurn: '',
            turnOrder: deleteField(),
            winnerTeam: deleteField(),
            winningSequence: deleteField(),
            lastMove: deleteField()
        };
        const players = { ...game.players };
        Object.entries(game.players).forEach(([uid, player]) => {
            if (!isRealPlayer(player) || (player.isBot && !player.cpu && player.status === 'offline')) {
                delete players[uid];
                updates[`players.${uid}`] = deleteField();
            } else {
                updates[`players.${uid}.hand`] = deleteField();
            }
        });
        const newHost = pickNewHost({ ...game, players });
        if (newHost) updates[`players.${newHost}.isHost`] = true;
        return updates;
    });

export const joinGame = async (roomId: string, playerUid: string, playerName: string, password?: string): Promise<void> => {
    const gameSnap = await getDoc(gameDoc(roomId));
    if (!gameSnap.exists()) throw new Error('Game not found');

    // Checked outside the transaction because it is slow on purpose; it never changes for a room
    const room = gameSnap.data() as FirestoreGame;
    const passwordOk = !room.isPrivate
        || isRealPlayer(room.players[playerUid])
        || await checkPassword(password, room);

    await updateGame(roomId, (game) => {
        // Already in the game: this is a reconnection
        if (isRealPlayer(game.players[playerUid])) {
            return {
                [`players.${playerUid}.status`]: 'online',
                [`players.${playerUid}.lastSeen`]: Date.now()
            };
        }
        if (game.status !== 'waiting') throw new Error('Game is defined as already playing or finished');
        if (Object.keys(realPlayers(game)).length >= (game.maxPlayers || 4)) throw new Error('Room is full');
        if (!passwordOk) throw new Error('Invalid Password');

        const newPlayer: FirestorePlayer = {
            uid: playerUid,
            name: playerName,
            isHost: false,
            status: 'online',
            lastSeen: Date.now()
        };
        return { [`players.${playerUid}`]: newPlayer };
    });

    // startGame does this too, so a failure here must not undo the join
    await assignPairs(roomId).catch(err => console.error('Failed to assign teams', err));
};

/** Puts a bot in a free seat of the waiting room. */
export const addBot = async (roomId: string): Promise<void> => {
    await updateGame(roomId, (game) => {
        const bot = planBot(game, Date.now());
        return { [`players.${bot.uid}`]: bot, [`wins.${bot.uid}`]: deleteField() };
    });
    await assignPairs(roomId).catch(err => console.error('Failed to assign teams', err));
};

/** Frees the seat of a bot, for example to let a person in. */
export const removeBot = (roomId: string, botUid: string): Promise<void> =>
    updateGame(roomId, (game) =>
        game.status === 'waiting' && game.players[botUid]?.cpu ? { [`players.${botUid}`]: deleteField() } : null);

/** Sets the teams as soon as the fourth player is in the waiting room. */
const assignPairs = (roomId: string): Promise<void> =>
    updateGame(roomId, (game) => {
        const pairs = game.status === 'waiting' ? planPairs(game) : null;
        if (!pairs) return null;
        const updates: Record<string, unknown> = pairs.redrawn ? { teamWins: deleteField() } : {};
        Object.entries(pairs.teams).forEach(([uid, team]) => {
            if (game.players[uid].team === team && game.players[uid].color) return;
            updates[`players.${uid}.team`] = team;
            updates[`players.${uid}.color`] = teamFromNumber(team);
        });
        return Object.keys(updates).length > 0 ? updates : null;
    });

/**
 * Leaves the room. During a game the seat stays and a bot plays it, so the
 * others can finish; the player can still come back with the room code.
 */
export const leaveGame = (roomId: string, playerUid: string): Promise<void> =>
    updateGame(roomId, (game) => {
        const player = game.players[playerUid];
        if (!player) return null;

        const players = { ...game.players };
        const updates: Record<string, unknown> = {};
        if (game.status === 'playing' && isRealPlayer(player)) {
            players[playerUid] = { ...player, status: 'offline', isBot: true };
            updates[`players.${playerUid}.status`] = 'offline';
            updates[`players.${playerUid}.isBot`] = true;
        } else {
            delete players[playerUid];
            updates[`players.${playerUid}`] = deleteField();
            if (humanPlayers({ players }).length === 0) {
                Object.keys(players).forEach(uid => { updates[`players.${uid}`] = deleteField(); });
                return updates; // Bots do not keep an empty room open
            }
        }

        const newHost = pickNewHost({ ...game, players });
        if (newHost) {
            updates[`players.${newHost}.isHost`] = true;
            if (players[playerUid]?.isHost) updates[`players.${playerUid}.isHost`] = false;
        }
        return updates;
    });

export const updateGameStatus = async (roomId: string, status: GameStatus): Promise<void> => {
    const gameRef = doc(db, GAMES_COLLECTION, roomId);
    await updateDoc(gameRef, { status });
};

const turnFields = (playerUid: string, { hand, ...turn }: TurnUpdate) => ({
    ...turn,
    [`players.${playerUid}.hand`]: hand
});

/** Plays a card. The rules, the turn and the win are all checked against the stored game. */
export const makeMove = (roomId: string, playerUid: string, row: number, col: number, card: string): Promise<void> =>
    updateGame(roomId, (game) =>
        turnFields(playerUid, applyMove(game, playerUid, { row, col, card }, Date.now())));

/**
 * Plays the turn of a bot or idle player. Every connected browser may try this at
 * once: `turnId` (the turnStartedAt they saw) lets only the first one through.
 */
export const playTurnFor = async (roomId: string, playerUid: string, turnId?: number): Promise<void> => {
    try {
        await updateGame(roomId, (game) => {
            const player = game.players[playerUid];
            const hand = player?.hand || [];
            const board = toBoardState(game.board);
            const move = player && calculateBotMove(board, { team: playerTeam(player), hand });
            return turnFields(playerUid, move
                ? applyMove(game, playerUid, move, Date.now(), turnId)
                : applyDiscard(game, playerUid, hand[0], Date.now(), turnId));
        });
    } catch (err) {
        if (!(err instanceof GameRuleError)) throw err; // Someone else already played this turn
    }
};

/** Moves on when the turn belongs to someone who is no longer in the game. */
export const skipMissingTurn = (roomId: string): Promise<void> =>
    updateGame(roomId, (game) => {
        if (game.status !== 'playing' || (game.currentTurn && isRealPlayer(game.players[game.currentTurn]))) return null;
        return { currentTurn: nextTurnUid(game, game.currentTurn), turnStartedAt: Date.now() };
    });

export const subscribeToGame = (
    roomId: string,
    callback: (game: FirestoreGame | null) => void,
    onError?: (error: Error) => void
) =>
    onSnapshot(gameDoc(roomId), (snap) => {
        callback(snap.exists() ? toClientGame(snap.id, snap.data() as FirestoreGame) : null);
    }, (error) => {
        console.error('Game subscription failed:', error);
        onError?.(error);
    });

export const updateHeartbeat = async (roomId: string, playerUid: string): Promise<void> => {
    // We use a light update just for the timestamp
    const gameRef = doc(db, GAMES_COLLECTION, roomId);
    await updateDoc(gameRef, {
        [`players.${playerUid}.lastSeen`]: Date.now(),
        [`players.${playerUid}.status`]: 'online'
    });
};

export const setPlayerOffline = async (roomId: string, playerUid: string): Promise<void> => {
    const gameRef = doc(db, GAMES_COLLECTION, roomId);
    await updateDoc(gameRef, {
        [`players.${playerUid}.status`]: 'offline'
    });
};

export const removePlayer = async (roomId: string, playerUid: string): Promise<void> => {
    const gameRef = doc(db, GAMES_COLLECTION, roomId);
    await updateDoc(gameRef, {
        [`players.${playerUid}`]: deleteField()
    });
};

export const setPlayerBot = async (roomId: string, playerUid: string, isBot: boolean): Promise<void> => {
    const gameRef = doc(db, GAMES_COLLECTION, roomId);
    await updateDoc(gameRef, {
        [`players.${playerUid}.isBot`]: isBot
    });
};

export const discardCard = (roomId: string, playerUid: string, cardToDiscard: string): Promise<void> =>
    updateGame(roomId, (game) =>
        turnFields(playerUid, applyDiscard(game, playerUid, cardToDiscard, Date.now())));

/** Gives the room a host again when the current one is gone. */
export const promoteNewHost = (roomId: string): Promise<void> =>
    updateGame(roomId, (game) => {
        const newHost = pickNewHost(game);
        if (!newHost) return null;
        const updates: Record<string, unknown> = { [`players.${newHost}.isHost`]: true };
        Object.entries(realPlayers(game)).forEach(([uid, player]) => {
            if (player.isHost) updates[`players.${uid}.isHost`] = false;
        });
        return updates;
    });

export const listActiveGames = (callback: (games: FirestoreGame[]) => void) => {
    // Note: Removed orderBy('createdAt', 'desc') to avoid requiring a composite index in Firestore.
    // We sort client-side instead.
    const q = query(
        collection(db, GAMES_COLLECTION),
        where('status', '==', 'waiting'),
        limit(20)
    );

    return onSnapshot(q, (snapshot) => {
        const games: FirestoreGame[] = [];
        const now = Date.now();

        snapshot.forEach((docSnap) => {
            const data = docSnap.data() as FirestoreGame;

            // Rooms nobody has been in for a while are deleted by whoever opens the lobby
            const players = Object.values(realPlayers(data));
            const lastSeen = Math.max(0, ...players.map(p => p.lastSeen || 0));
            if (now - Math.max(lastSeen, data.createdAt || 0) > ABANDONED_ROOM_MS) {
                deleteDoc(docSnap.ref).catch(console.error);
                return;
            }
            if (humanPlayers(data).length === 0) return;

            // The list only needs room details, so cards never reach the screens from here
            games.push({ ...toClientGame(docSnap.id, data), deck: [], discardPile: [] });
        });

        // Client-side sort: Newest first
        games.sort((a, b) => b.createdAt - a.createdAt);

        callback(games);
    });
};

// Emulator only: against the real project this would delete everyone's games
export const deleteAllGames = async () => {
    if (!isEmulator) throw new Error('deleteAllGames only runs against the emulator');
    const q = query(collection(db, GAMES_COLLECTION));
    const snapshot = await getDocs(q);
    const deletePromises = snapshot.docs.map(doc => deleteDoc(doc.ref));
    await Promise.all(deletePromises);
};
