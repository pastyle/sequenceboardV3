import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useGameConnection } from '../hooks/useGameConnection';
import { useGameState } from '../hooks/useGameState';
import { fill, useLanguage } from '../i18n';
import { subscribeToGame } from '../services/game';
import type { FirestoreGame } from '../types/firebase';
import { LoadingScreen, MissingRoomScreen } from '../ui/StatusScreens';
import { CreateGameScreen } from './lobby/CreateGameScreen';
import { JoinGameScreen } from './lobby/JoinGameScreen';
import { WaitingRoom } from './lobby/WaitingRoom';
import { MatchView } from './MatchView';

/** Lê a sala sem entrar nela. undefined: ainda carregando; null: não existe. */
function useRoom(code: string): FirestoreGame | null | undefined {
    const [room, setRoom] = useState<{ code: string; game: FirestoreGame | null }>();
    useEffect(() => subscribeToGame(code, game => setRoom({ code, game })), [code]);
    return room?.code === code ? room.game : undefined;
}

const useRoomCode = () => (useParams<{ code: string }>().code ?? '').toUpperCase();

export const CreateRoute: React.FC<{ uid: string }> = ({ uid }) => {
    const navigate = useNavigate();
    const { createGame } = useGameConnection();
    return (
        <CreateGameScreen onCreate={async (name, maxPlayers, isPrivate, password) => {
            const code = await createGame(uid, name, maxPlayers, isPrivate, password);
            navigate(`/game/${code}`, { replace: true });
        }} />
    );
};

export const JoinRoute: React.FC<{ uid: string }> = ({ uid }) => {
    const code = useRoomCode();
    const navigate = useNavigate();
    const room = useRoom(code);
    const { joinGame } = useGameConnection();

    if (room === undefined) return <LoadingScreen />;
    if (!room) return <MissingRoomScreen onExit={() => navigate('/')} />;
    if (room.players?.[uid]?.name) return <Navigate to={`/game/${code}`} replace />;
    return <JoinGameScreen game={room} onExit={() => navigate('/')} onJoin={(name, password) => joinGame(code, uid, name, password)} />;
};

/** Só abre a conexão da partida para quem já está na sala; os outros vão para a tela de entrar. */
export const GameRoute: React.FC<{ uid: string }> = ({ uid }) => {
    const code = useRoomCode();
    const navigate = useNavigate();
    const room = useRoom(code);

    if (room === undefined) return <LoadingScreen />;
    if (!room) return <MissingRoomScreen onExit={() => navigate('/')} />;
    if (!room.players?.[uid]?.name) return <Navigate to={`/entrar/${code}`} replace />;
    return <ConnectedGame key={code} code={code} uid={uid} />;
};

const ConnectedGame: React.FC<{ code: string; uid: string }> = ({ code, uid }) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const connection = useGameConnection(code);
    const { game, leaveGame, startGame, loading } = connection;
    // Volta todos para a sala de espera da mesma sala. A função vem da frente BACK (feat/back); sem ela, o anfitrião recomeça direto.
    const returnToLobby = (connection as { returnToLobby?: () => Promise<void> }).returnToLobby;
    const { state, handleCardClick, handleBoardClick, handleDiscard, canDiscard, resetGame, turnError, localPlayer, isMyTurn } = useGameState(game, uid);
    const [notice, setNotice] = useState('');
    const wasAway = useRef<Record<string, boolean>>({});

    useEffect(() => { localStorage.setItem('lastGameRoomId', code); }, [code]);

    // Avisa quando alguém que tinha caído volta para a partida.
    useEffect(() => {
        state.players.forEach(p => {
            if (!p.uid || p.uid === uid) return;
            const away = p.connectionStatus === 'offline';
            if (wasAway.current[p.uid] && !away) setNotice(fill(t.game_reconnected, { name: p.name }));
            wasAway.current[p.uid] = away;
        });
    }, [state.players, uid, t]);
    useEffect(() => {
        if (!notice) return;
        const id = setTimeout(() => setNotice(''), 3000);
        return () => clearTimeout(id);
    }, [notice]);

    if (!game) return <LoadingScreen />;

    if (game.status === 'waiting') {
        return (
            <WaitingRoom
                game={game} currentUserUid={uid} loading={loading} onStartGame={startGame}
                onLeaveGame={async () => {
                    localStorage.removeItem('lastGameRoomId');
                    navigate('/');
                    await leaveGame(code, uid);
                }}
            />
        );
    }

    // O estado local começa com jogadores de exemplo até receber os da sala.
    if (!localPlayer) return <LoadingScreen />;

    return (
        <>
            <MatchView
                roomId={code} state={state} localPlayer={localPlayer} isMyTurn={isMyTurn}
                turnStartedAt={game.turnStartedAt} lastMove={game.lastMove} canDiscard={canDiscard} notYourTurn={!!turnError}
                onPick={handleCardClick} onCell={handleBoardClick} onDiscard={handleDiscard} canRestart={!!returnToLobby || !!localPlayer.isHost} onRestart={returnToLobby ?? resetGame}
                onExit={() => navigate('/')}
            />
            {notice && <div className="pn aviso" role="status" style={{ '--b': '#8DFFF4' } as React.CSSProperties}>{notice}</div>}
        </>
    );
};
