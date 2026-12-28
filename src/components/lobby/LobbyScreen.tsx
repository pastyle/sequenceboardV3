import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fill, useLanguage } from '../../i18n';
import { gameExists, listActiveGames } from '../../services/game';
import type { FirestoreGame } from '../../types/firebase';
import { Icon } from '../../ui/Icon';
import { Logo, Scene, SettingsButtons } from '../../ui/Scene';
import { Tower } from '../../ui/Tower';
import { LobbyBoard } from './LobbyBoard';
import { seatedPlayers, seatTeams } from './seats';

const RoomButton: React.FC<{ game: FirestoreGame; onOpen: () => void }> = ({ game, onOpen }) => {
    const { t } = useLanguage();
    const players = seatedPlayers(game);
    const full = players.length >= game.maxPlayers;
    const teams = seatTeams(game.maxPlayers);
    const host = players.find(p => p.isHost) ?? players[0];
    return (
        <button type="button" className="pn sala" disabled={full} onClick={onOpen}>
            <span className="linha">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, font: "italic 800 23px/1 'Exo 2', sans-serif", letterSpacing: '0.03em' }}>
                    {game.roomId}
                    {game.isPrivate && <span role="img" aria-label={t.lobby_locked}><Icon name="lock" size={22} /></span>}
                </span>
                <svg role="img" aria-label={`${players.length}/${game.maxPlayers}`} width={game.maxPlayers * 26} height="34" viewBox={`0 0 ${game.maxPlayers * 26} 34`}>
                    {teams.map((team, i) => (
                        <g key={i} transform={`translate(${13 + i * 26} 25)`}>
                            {i < players.length
                                ? <Tower team={team} size={11} height={20} stroke={1.5} />
                                : <ellipse rx="10" ry="5.6" fill="#0D0636" stroke="#8B7BE8" strokeWidth="1.5" strokeDasharray="3 3" />}
                        </g>
                    ))}
                </svg>
            </span>
            <span className="linha" style={{ marginTop: 4 }}>
                <span className="suave" style={{ fontSize: 15 }}>{fill(t.lobby_roomOf, { name: host?.name ?? '?' })}</span>
                <span style={{ font: "italic 800 17px/1 'Exo 2', sans-serif", textTransform: 'uppercase', color: full ? '#C9C0F2' : '#8DFFF4' }}>{full ? t.lobby_full : t.lobby_join}</span>
            </span>
        </button>
    );
};

export const LobbyScreen: React.FC = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [rooms, setRooms] = useState<FirestoreGame[]>([]);
    const [code, setCode] = useState('');
    const [lastRoom, setLastRoom] = useState<string | null>(null);

    useEffect(() => listActiveGames(setRooms), []);

    useEffect(() => {
        const saved = localStorage.getItem('lastGameRoomId');
        if (!saved) return;
        let alive = true;
        gameExists(saved).then(exists => {
            if (!exists) localStorage.removeItem('lastGameRoomId');
            else if (alive) setLastRoom(saved);
        }).catch(() => undefined);
        return () => { alive = false; };
    }, []);

    const openByCode = (e: React.FormEvent) => {
        e.preventDefault();
        if (code.trim()) navigate(`/entrar/${code.trim()}`);
    };

    return (
        <Scene>
            <div className="lobby-topo"><SettingsButtons /></div>
            <h1 className="lobby-titulo"><Logo /></h1>
            <div className="lobby" style={{ position: 'static' }}>
                <LobbyBoard />
                <nav className="lobby-menu" style={{ position: 'relative', zIndex: 2 }}>
                    <button type="button" className="bt p g" onClick={() => navigate('/criar')}><Icon name="plus" />{t.lobby_create}</button>
                    {lastRoom && (
                        <button type="button" className="bt" style={{ minHeight: 78 }} onClick={() => navigate(`/game/${lastRoom}`)}>
                            <Icon name="play" />
                            <span style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
                                <span>{t.lobby_continue}</span>
                                <span style={{ font: "600 15px/1 'Open Sans', sans-serif", letterSpacing: 0, textTransform: 'none', color: '#E4DDFF' }}>{t.lobby_room} {lastRoom}</span>
                            </span>
                        </button>
                    )}
                    <form className="pn campo" style={{ padding: '18px 20px 20px' }} onSubmit={openByCode}>
                        <label className="lb" htmlFor="codigo">{t.lobby_joinWithCode}</label>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                            <input className="in" id="codigo" type="text" maxLength={6} autoComplete="off" autoCapitalize="characters" placeholder="K7M2QX" value={code} onChange={e => setCode(e.target.value.toUpperCase())} style={{ letterSpacing: '0.14em' }} />
                            <button type="submit" className="bt m" style={{ minHeight: 62 }} disabled={!code.trim()}>{t.lobby_join}</button>
                        </div>
                    </form>
                </nav>
                <section className="lobby-salas" style={{ position: 'relative', zIndex: 2 }}>
                    <h2 className="tt" style={{ fontSize: 28, marginBottom: 18 }}>{t.lobby_openRooms}</h2>
                    <div className="lista">
                        {rooms.length === 0 && <div className="pn" style={{ padding: '18px 20px', '--b': '#4A3BA8', '--in': '#1B1152' } as React.CSSProperties}>{t.lobby_noRooms}</div>}
                        {rooms.map(game => <RoomButton key={game.roomId} game={game} onOpen={() => navigate(`/entrar/${game.roomId}`)} />)}
                    </div>
                </section>
            </div>
        </Scene>
    );
};
