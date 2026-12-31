import { useState, useEffect, useCallback, useRef } from 'react';
import type { FirestoreGame, GameStatus } from '../types/firebase';
import {
    addBot as addBotService,
    createGame as createGameService,
    joinGame as joinGameService,
    removeBot as removeBotService,
    returnToLobby as returnToLobbyService,
    startGame as startGameService,
    leaveGame as leaveGameService,
    subscribeToGame,
    updateGameStatus as updateGameStatusService,
    updateHeartbeat,
    setPlayerOffline
} from '../services/game';
import { steadyInterval } from '../utils/steady-interval';
import { useAuth } from './useAuth';

export const useGameConnection = (initialRoomId: string | null = null) => {
    const [game, setGame] = useState<FirestoreGame | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);
    const [roomId, setRoomId] = useState<string | null>(initialRoomId);
    const { user } = useAuth();
    const uid = user?.uid;
    // Room whose first answer from Firebase already arrived
    const [syncedRoom, setSyncedRoom] = useState<string | null>(null);

    // Presence is only written while this player is really in the room. Writing it
    // for anyone else would create a nameless "ghost" player in the database.
    const inRoomRef = useRef(false);
    const inRoom = !!uid && !!game && game.roomId === roomId && !!game.players[uid];

    // Heartbeat Loop & Disconnect Handler
    useEffect(() => {
        if (!roomId || !uid || !inRoom) return;

        const beat = () => {
            if (!inRoomRef.current) return;
            updateHeartbeat(roomId, uid).catch(err => console.error('Heartbeat failed', err));
        };
        const goOffline = () => {
            if (!inRoomRef.current) return;
            setPlayerOffline(roomId, uid).catch(err => console.error('Failed to go offline', err));
        };

        // 1. Send initial heartbeat
        beat();

        // 2. Repeat every 5s, also in a background tab, and as soon as the tab is shown again
        const stopBeating = steadyInterval(beat, 5000);
        const onVisibilityChange = () => { if (!document.hidden) beat(); };
        document.addEventListener('visibilitychange', onVisibilityChange);

        // 3. Handle tab close / refresh
        window.addEventListener('beforeunload', goOffline);

        return () => {
            stopBeating();
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('beforeunload', goOffline);
            // Also mark offline on unmount (e.g. navigation away)
            goOffline();
        };
    }, [roomId, uid, inRoom]);

    // Subscribe to game updates once signed in (the database may refuse anonymous readers)
    useEffect(() => {
        if (!roomId || !uid) return;

        const unsubscribe = subscribeToGame(roomId, (updatedGame) => {
            inRoomRef.current = !!updatedGame?.players[uid];
            setGame(updatedGame);
            setSyncedRoom(roomId);
        }, (err) => {
            setError(err);
            setSyncedRoom(roomId);
        });

        return () => unsubscribe();
    }, [roomId, uid]);

    const createGame = useCallback(async (userUid: string, userName: string, maxPlayers: number, isPrivate: boolean, password?: string, turnSeconds?: number, hardcore?: boolean) => {
        setLoading(true);
        setError(null);
        try {
            const newRoomId = await createGameService(userUid, userName, maxPlayers, isPrivate, password, turnSeconds, hardcore);
            setRoomId(newRoomId);
            localStorage.setItem('lastGameRoomId', newRoomId);
            localStorage.setItem('lastPlayerName', userName);
            return newRoomId;
        } catch (err) {
            setError(err as Error);
            throw err;
        } finally {
            setLoading(false);
        }
    }, []);

    const joinGame = useCallback(async (code: string, userUid: string, userName: string, password?: string) => {
        setLoading(true);
        setError(null);
        try {
            await joinGameService(code, userUid, userName, password);
            setRoomId(code);
            localStorage.setItem('lastGameRoomId', code);
            localStorage.setItem('lastPlayerName', userName);
        } catch (err) {
            setError(err as Error);
            throw err;
        } finally {
            setLoading(false);
        }
    }, []);

    const leaveGame = useCallback(async (code: string, userUid: string) => {
        setLoading(true);
        inRoomRef.current = false; // No more presence writes from here on
        try {
            await leaveGameService(code, userUid);
            setRoomId(null);
            setGame(null);
        } catch (err) {
            setError(err as Error);
            console.error(err);
        } finally {
            setLoading(false);
        }
    }, []);

    const updateStatus = useCallback(async (status: GameStatus) => {
        if (!roomId) return;
        try {
            await updateGameStatusService(roomId, status);
        } catch (err) {
            console.error("Failed to update status", err);
        }
    }, [roomId]);

    const startGame = useCallback(async () => {
        if (!roomId) return;
        setLoading(true);
        try {
            await startGameService(roomId);
        } catch (err) {
            setError(err as Error);
            console.error("Failed to start game", err);
        } finally {
            setLoading(false);
        }
    }, [roomId]);

    const returnToLobby = useCallback(async () => {
        if (!roomId) return;
        try {
            await returnToLobbyService(roomId);
        } catch (err) {
            setError(err as Error);
            console.error('Failed to return to the lobby', err);
        }
    }, [roomId]);

    const addBot = useCallback(async () => {
        if (!roomId) return;
        await addBotService(roomId).catch(err => console.error('Failed to add a bot', err));
    }, [roomId]);

    const removeBot = useCallback(async (botUid: string) => {
        if (!roomId) return;
        await removeBotService(roomId, botUid).catch(err => console.error('Failed to remove the bot', err));
    }, [roomId]);

    return {
        game: roomId ? game : null,
        // Until the first answer arrives, "no game" does not mean the room is gone
        loading: loading || (!!roomId && syncedRoom !== roomId),
        error,
        roomId,
        createGame,
        joinGame,
        leaveGame,
        updateStatus,
        startGame,
        returnToLobby,
        addBot,
        removeBot
    };
};
