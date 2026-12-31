import React, { useState } from 'react';
import { fill, useLanguage } from '../../i18n';
import type { FirestoreGame } from '../../types/firebase';
import { Scene, TopBar } from '../../ui/Scene';
import { Slab, Tower } from '../../ui/Tower';
import { seatedPlayers, seatTeams } from './seats';

interface JoinGameScreenProps {
    game: FirestoreGame;
    onJoin: (name: string, password?: string) => Promise<void>;
    onExit: () => void;
}

type Problem = 'wrong' | 'full' | 'started' | 'error';

const PROBLEMS: Record<string, Problem> = {
    'Invalid Password': 'wrong',
    'Room is full': 'full',
    'Game is defined as already playing or finished': 'started',
};

export const JoinGameScreen: React.FC<JoinGameScreenProps> = ({ game, onJoin, onExit }) => {
    const { t } = useLanguage();
    const [name, setName] = useState(() => localStorage.getItem('lastPlayerName') ?? '');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<Problem | null>(null);

    const players = seatedPlayers(game);
    const teams = seatTeams(game.maxPlayers);
    const host = players.find(p => p.isHost) ?? players[0];

    let problem = failure;
    if (game.status !== 'waiting') problem = 'started';
    else if (players.length >= game.maxPlayers) problem = 'full';
    const closed = problem === 'full' || problem === 'started';

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (closed) { onExit(); return; }
        if (busy || !name.trim() || (game.isPrivate && !password)) return;
        setBusy(true);
        setFailure(null);
        try {
            await onJoin(name.trim(), password || undefined);
        } catch (err) {
            setFailure(PROBLEMS[(err as Error).message] ?? 'error');
            setBusy(false);
        }
    };

    return (
        <Scene>
            <TopBar onBack={onExit} />
            <main className="dupla">
                <svg aria-hidden="true" viewBox="0 200 760 400" style={{ width: '100%' }}>
                    <ellipse cx="380" cy="420" rx="380" ry="200" fill="url(#glow)" />
                    <Slab cx={380} cy={400} hw={240} hh={134} depth={30} />
                    <Slab cx={380} cy={380} hw={110} hh={61} depth={20} />
                    <text transform="matrix(0.873 0.487 -0.873 0.487 217 436)" fontFamily="'Exo 2', sans-serif" fontSize="48" fontWeight="500" fill="#FFFFFF">{game.roomId}</text>
                    {players.slice(0, 4).map((p, i) => {
                        const spot = [[250, 372], [510, 372], [380, 318], [380, 480]][i];
                        return <g key={p.uid} transform={`translate(${spot[0]} ${spot[1]})`}><Tower team={teams[i] ?? 'red'} size={34} height={78} stroke={3.1} /></g>;
                    })}
                </svg>
                <form className="pn ficha" onSubmit={submit}>
                    <div>
                        <h1 className="tt" style={{ fontSize: 'clamp(32px, 3.4vw, 46px)' }}>{t.join_title}</h1>
                        <p className="suave" style={{ marginTop: 12, fontSize: 18 }}>{fill(t.join_table, { name: host?.name ?? '?', n: players.length, max: game.maxPlayers })}</p>
                        {game.hardcore && <p className="suave" style={{ marginTop: 4, fontSize: 18 }}>{t.wait_hardcore}</p>}
                    </div>
                    {!closed && (
                        <div className="campo">
                            <label className="lb" htmlFor="nome">{t.create_name}</label>
                            <input className="in" id="nome" type="text" maxLength={20} placeholder={t.create_namePlaceholder} value={name} onChange={e => setName(e.target.value)} required />
                        </div>
                    )}
                    {!closed && game.isPrivate && (
                        <div className="campo">
                            <label className="lb" htmlFor="senha">{t.create_password}</label>
                            <input className={`in ${problem === 'wrong' ? 'ruim' : ''}`} id="senha" type="password" autoComplete="off" maxLength={10} placeholder={t.join_passwordPlaceholder} value={password} onChange={e => { setPassword(e.target.value); setFailure(null); }} required />
                        </div>
                    )}
                    {problem && (
                        <div className="pn erro" role="alert">
                            <strong>{t[`join_${problem}Title`]}</strong>
                            <p style={{ marginTop: 4 }}>{problem === 'error' ? t.ui_unknownError : t[`join_${problem}Text`]}</p>
                        </div>
                    )}
                    <button type="submit" className="bt p g" disabled={busy}>{closed ? t.join_otherRooms : busy ? t.join_submitting : t.lobby_join}</button>
                </form>
            </main>
        </Scene>
    );
};
