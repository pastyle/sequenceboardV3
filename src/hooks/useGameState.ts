import { useEffect, useReducer, useCallback, useRef, useState } from 'react';
import type { GameState, BoardState, Team, Player, CellPosition } from '../types/game.types';
import type { FirestoreGame } from '../types/firebase';
import { createDeck } from '../game/deck';
import { BOARD_MATRIX, CARDS_PER_PLAYER } from '../game/constants';
import { isValidMove } from '../game/rules';
import { toBoardState, teamFromNumber } from '../game/engine';
import { planMonitorActions, type MonitorAction, type MonitorClock } from '../game/monitor';
import * as gameService from '../services/game';
import { steadyInterval } from '../utils/steady-interval';
import { hasAnyValidMove } from '../utils/move-detection';

const INITIAL_PLAYERS: Player[] = [
    { id: 1, name: 'Player 1', team: 'red', hand: [] },
    { id: 2, name: 'Player 2', team: 'blue', hand: [] }
];

// Helper to init board
const createInitialBoard = (): BoardState => {
    return BOARD_MATRIX.map(row =>
        row.map(cardVal => ({
            card: cardVal,
            owner: null,
            isLocked: false
        }))
    );
};

const createInitialState = (): GameState => {
    const deck = createDeck();
    const players = JSON.parse(JSON.stringify(INITIAL_PLAYERS)); // Deep copy

    // Deal cards
    players.forEach((player: Player) => {
        for (let i = 0; i < CARDS_PER_PLAYER; i++) {
            if (deck.length > 0) player.hand.push(deck.pop()!);
        }
    });

    return {
        deck,
        players,
        currentPlayerIndex: 0,
        board: createInitialBoard(),
        selectedCardIndex: -1,
        winner: null,
        winningCells: []
    };
};

type Action =
    | { type: 'SELECT_CARD'; index: number }
    | { type: 'PLACE_MARKER'; row: number; col: number; team: Team }
    | { type: 'REMOVE_MARKER'; row: number; col: number }
    | { type: 'FINISH_TURN' }
    | { type: 'SET_WINNER'; team: Team; sequence: CellPosition[] }
    | { type: 'RESET_GAME' }
    | { type: 'SETUP_WIN_SCENARIO' }
    | { type: 'SYNC_GAME_DATA'; game: FirestoreGame; currentUserUid: string };

function gameReducer(state: GameState, action: Action): GameState {
    switch (action.type) {
        case 'SELECT_CARD':
            return {
                ...state,
                selectedCardIndex: state.selectedCardIndex === action.index ? -1 : action.index
            };

        case 'PLACE_MARKER': {
            const newBoard = [...state.board];
            newBoard[action.row] = [...newBoard[action.row]];
            newBoard[action.row][action.col] = {
                ...newBoard[action.row][action.col],
                owner: action.team
            };
            return { ...state, board: newBoard };
        }

        case 'REMOVE_MARKER': {
            const newBoard = [...state.board];
            newBoard[action.row] = [...newBoard[action.row]];
            newBoard[action.row][action.col] = {
                ...newBoard[action.row][action.col],
                owner: null
            };
            return { ...state, board: newBoard };
        }

        case 'FINISH_TURN': {
            const currentPlayer = state.players[state.currentPlayerIndex];
            const newPlayers = [...state.players];
            const newDeck = [...state.deck];

            const newHand = currentPlayer.hand.filter((_, i) => i !== state.selectedCardIndex);

            // Draw new card
            if (newDeck.length > 0) {
                newHand.push(newDeck.pop()!);
            }

            newPlayers[state.currentPlayerIndex] = {
                ...currentPlayer,
                hand: newHand
            };

            return {
                ...state,
                players: newPlayers,
                deck: newDeck,
                currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
                selectedCardIndex: -1 // Reset selection
            };
        }

        case 'SET_WINNER':
            return {
                ...state,
                winner: action.team,
                winningCells: action.sequence,
                selectedCardIndex: -1
            };

        case 'RESET_GAME':
            return createInitialState();

        case 'SETUP_WIN_SCENARIO': {
            const newState = createInitialState();
            const row = 1;
            for (let col = 1; col <= 4; col++) {
                newState.board[row][col].owner = 'red';
            }
            newState.players[0].hand[0] = 'A♥';
            newState.players[0].hand[1] = 'J♠';
            newState.players[0].hand[2] = 'J♣';

            return newState;
        }

        case 'SYNC_GAME_DATA': {
            const { game } = action;

            // Use turnOrder as top-level source of truth for player sequence
            // Filter to only include UIDs that still have player data (handles disconnected/removed players)
            const playerUids = (game.turnOrder || Object.keys(game.players).sort())
                .filter(uid => game.players[uid]); // Critical: only process players that still exist

            const newPlayers: Player[] = (playerUids
                .map((uid, index) => {
                    const fsPlayer = game.players[uid];

                    // Safety check: skip if player data is temporarily missing
                    // (can happen during reconnections/bot deactivation)
                    if (!fsPlayer || !fsPlayer.name) {
                        console.warn(`[GAME STATE] Player ${uid} temporarily missing, skipping...`);
                        return null;
                    }

                    return {
                        id: index + 1,
                        name: fsPlayer.name,
                        team: (fsPlayer.color || (index % 2 === 0 ? 'red' : 'blue')) as Team,
                        hand: fsPlayer.hand || [],
                        uid: uid,
                        isHost: fsPlayer.isHost,
                        connectionStatus: fsPlayer.status,
                        isBot: fsPlayer.isBot,
                        cpu: fsPlayer.cpu,
                        lastSeen: fsPlayer.lastSeen,
                        wins: game.wins?.[uid] ?? 0
                    };
                })
                .filter(p => p !== null)) as Player[];

            const newBoard = toBoardState(game.board);

            // Find current player - with safety check
            const currentTurnUid = game.currentTurn;
            const currentPlayerIndex = newPlayers.findIndex(p => p.uid === currentTurnUid);

            if (currentPlayerIndex === -1) {
                console.warn(`[GAME STATE] Current turn player ${currentTurnUid} not found in players list`);
                // Could happen if current player just disconnected - game will update on next snapshot
            }

            return {
                ...state,
                players: newPlayers,
                deck: game.deck,
                board: newBoard,
                // A card picked in a previous turn must not stay selected (the bot may have played it)
                selectedCardIndex: currentTurnUid === action.currentUserUid ? state.selectedCardIndex : -1,
                currentPlayerIndex: currentPlayerIndex !== -1 ? currentPlayerIndex : 0,
                winner: game.winnerTeam
                    ? (typeof game.winnerTeam === 'number' ? teamFromNumber(game.winnerTeam) : game.winnerTeam as Team)
                    : null,
                winningCells: game.winningSequence
                    ? game.winningSequence.map(cell => ({ row: cell.r, col: cell.c }))
                    : []
            };
        }

        default:
            return state;
    }
}

const runMonitorAction = (roomId: string, action: MonitorAction): Promise<void> => {
    switch (action.type) {
        case 'offline': return gameService.setPlayerOffline(roomId, action.uid);
        case 'remove': return gameService.removePlayer(roomId, action.uid);
        case 'enableBot': return gameService.setPlayerBot(roomId, action.uid, true);
        case 'disableBot': return gameService.setPlayerBot(roomId, action.uid, false);
        case 'playTurn': return gameService.playTurnFor(roomId, action.uid, action.turnId);
        case 'skipMissingTurn': return gameService.skipMissingTurn(roomId);
        case 'promoteHost': return gameService.promoteNewHost(roomId);
    }
};

export function useGameState(game?: FirestoreGame | null, currentUserUid?: string) {
    const [state, dispatch] = useReducer(gameReducer, null, createInitialState);
    const [turnError, setTurnError] = useState<string | null>(null);

    // Every connected player keeps the game moving (presence, bots, idle turns, host),
    // so it does not depend on the host being online.
    const gameRef = useRef(game);
    useEffect(() => { gameRef.current = game; }, [game]);
    const roomId = game?.roomId;

    useEffect(() => {
        if (!roomId || !currentUserUid) return;
        const clock: MonitorClock = {};
        const running = new Set<string>();

        return steadyInterval(() => {
            const current = gameRef.current;
            if (!current || current.roomId !== roomId) return;
            planMonitorActions(current, currentUserUid, Date.now(), clock).forEach((action) => {
                const key = JSON.stringify(action);
                if (running.has(key)) return;
                running.add(key);
                runMonitorAction(roomId, action)
                    .catch(err => console.error(`[MONITOR] ${action.type} failed:`, err))
                    .finally(() => running.delete(key));
            });
        }, 1000);
    }, [roomId, currentUserUid]);

    useEffect(() => {
        if (game && currentUserUid) {
            dispatch({ type: 'SYNC_GAME_DATA', game, currentUserUid });
        }
    }, [game, currentUserUid]);

    const isMyTurn = useCallback(() => {
        if (!game || !currentUserUid) return false;
        return game.currentTurn === currentUserUid;
    }, [game, currentUserUid]);

    const handleCardClick = useCallback((index: number) => {
        if (state.winner) return;

        if (!isMyTurn()) {
            setTurnError('NÃO É A SUA VEZ');
            setTimeout(() => setTurnError(null), 2000);
            return;
        }

        dispatch({ type: 'SELECT_CARD', index });
    }, [state.winner, isMyTurn]);

    const handleBoardClick = useCallback(async (row: number, col: number) => {
        // Block if game is finished
        if (game?.status === 'finished' || game?.winnerTeam || state.winner) {
            console.log('[MOVE] Game already finished, move blocked');
            return;
        }

        if (!isMyTurn()) {
            setTurnError('NÃO É A SUA VEZ');
            setTimeout(() => setTurnError(null), 2000);
            return;
        }

        const currentPlayer = state.players[state.currentPlayerIndex];
        let selectedCard = state.selectedCardIndex !== -1 ? currentPlayer.hand[state.selectedCardIndex] : null;

        // Auto-select card logic
        if (!selectedCard) {
            const boardCard = state.board[row][col].card;
            // Find card in hand matching board card
            // Exclude Jacks from auto-select (User Req: "Essa interação não pode acontecer com os VALETES")
            const cardIndex = currentPlayer.hand.findIndex(c => c === boardCard);
            if (cardIndex !== -1 && !boardCard.startsWith('J')) {
                selectedCard = currentPlayer.hand[cardIndex];
                // We don't need to dispatch SELECT_CARD, we just use it directly for the move
            } else {
                return; // Nothing to do if no card selected and no auto-match
            }
        }

        const move = isValidMove(selectedCard!, row, col, state.board, currentPlayer.team);

        if (move.isValid && game && currentUserUid) {
            try {
                // The service checks the move again and decides the win from the stored game
                await gameService.makeMove(game.roomId, currentUserUid, row, col, selectedCard!);
                dispatch({ type: 'SELECT_CARD', index: -1 });
            } catch (err) {
                console.error('Failed to make move:', err);
            }
        }
    }, [state.winner, state.selectedCardIndex, state.players, state.board, state.currentPlayerIndex, isMyTurn, game, currentUserUid, dispatch]);

    const resetGame = useCallback(async () => {
        // Clear local UI state immediately (winning sequences, etc.)
        dispatch({ type: 'RESET_GAME' });

        if (roomId) {
            try {
                await gameService.startGame(roomId);
            } catch (err) {
                console.error('Failed to restart game:', err);
            }
        }
    }, [roomId]);

    const setupWinScenario = useCallback(() => {
        dispatch({ type: 'SETUP_WIN_SCENARIO' });
    }, []);

    // Handle discard action (when player has no valid moves)
    const handleDiscard = useCallback(async () => {
        if (!isMyTurn() || !roomId || !currentUserUid) return;

        const localPlayer = state.players.find(p => p.uid === currentUserUid);
        if (!localPlayer || state.selectedCardIndex < 0) {
            console.log('[DISCARD] No card selected');
            return;
        }

        const cardToDiscard = localPlayer.hand[state.selectedCardIndex];

        try {
            await gameService.discardCard(roomId, currentUserUid, cardToDiscard);
            dispatch({ type: 'SELECT_CARD', index: -1 });
        } catch (err) {
            console.error('[DISCARD] Failed:', err);
        }
    }, [roomId, currentUserUid, state.selectedCardIndex, state.players, isMyTurn]);

    // Check if player can discard (has no valid moves)
    const localPlayer = state.players.find(p => p.uid === currentUserUid);
    let canDiscard = false;

    if (isMyTurn() && localPlayer && game?.status === 'playing') {
        canDiscard = !hasAnyValidMove(localPlayer, state.board);
    }

    return {
        state,
        handleCardClick,
        handleBoardClick,
        handleDiscard,
        canDiscard,
        resetGame,
        setupWinScenario,
        turnError,
        isMyTurn: isMyTurn(),
        localPlayer: localPlayer
    };
}
