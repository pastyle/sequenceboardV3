import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_TURN_SECONDS, TURN_SECONDS_OPTIONS } from '../../game/config';
import { fill, useLanguage } from '../../i18n';
import type { Team } from '../../types/game.types';
import { Scene, TopBar } from '../../ui/Scene';
import { Slab, Tower } from '../../ui/Tower';

const SEATS: Record<number, { x: number; y: number; team: Team }[]> = {
    2: [{ x: 230, y: 330, team: 'red' }, { x: 530, y: 330, team: 'blue' }],
    3: [{ x: 210, y: 310, team: 'red' }, { x: 550, y: 310, team: 'blue' }, { x: 380, y: 426, team: 'green' }],
    4: [{ x: 380, y: 235, team: 'blue' }, { x: 210, y: 330, team: 'red' }, { x: 550, y: 330, team: 'red' }, { x: 380, y: 425, team: 'blue' }],
};

interface CreateGameScreenProps {
    onCreate: (name: string, maxPlayers: number, turnSeconds: number, hardcore: boolean, isPrivate: boolean, password?: string) => Promise<void>;
}

export const CreateGameScreen: React.FC<CreateGameScreenProps> = ({ onCreate }) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [name, setName] = useState(() => localStorage.getItem('lastPlayerName') ?? '');
    const [count, setCount] = useState(2);
    const [turnSeconds, setTurnSeconds] = useState<number>(DEFAULT_TURN_SECONDS);
    const [hardcore, setHardcore] = useState(false);
    const [isPrivate, setIsPrivate] = useState(false);
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy || !name.trim() || (isPrivate && !password.trim())) return;
        setBusy(true);
        setFailed(false);
        try {
            await onCreate(name.trim(), count, turnSeconds, hardcore, isPrivate, isPrivate ? password : undefined);
        } catch (err) {
            console.error('Create failed', err);
            setFailed(true);
            setBusy(false);
        }
    };

    return (
        <Scene>
            <TopBar onBack={() => navigate('/')} />
            <main className="dupla">
                <div style={{ textAlign: 'center' }}>
                    <svg aria-hidden="true" viewBox="0 60 760 510" style={{ width: '100%' }}>
                        <ellipse cx="380" cy="400" rx="400" ry="210" fill="url(#glow)" />
                        <Slab cx={380} cy={330} hw={300} hh={167} depth={44} />
                        <path d="M380 188L635 330L380 472L125 330Z" fill="none" stroke="#8DFFF4" strokeOpacity="0.5" strokeWidth="2" />
                        {count === 4 && (
                            <>
                                <path d="M210 330H550" stroke="#FFD27A" strokeWidth="3" strokeDasharray="3 9" />
                                <path d="M380 235V425" stroke="#8DFFF4" strokeWidth="3" strokeDasharray="3 9" />
                            </>
                        )}
                        {SEATS[count].map(s => (
                            <g key={`${count}-${s.x}-${s.y}`} transform={`translate(${s.x} ${s.y})`}><Tower team={s.team} size={48} height={150} stroke={4.3} rising /></g>
                        ))}
                    </svg>
                    <p className="tt" style={{ fontSize: 28 }}>{t[`create_mode${count}`]}</p>
                </div>
                <form className="pn ficha" onSubmit={submit}>
                    <h1 className="tt" style={{ fontSize: 'clamp(34px, 3.4vw, 46px)' }}>{t.lobby_create}</h1>
                    <div className="campo">
                        <label className="lb" htmlFor="nome">{t.create_name}</label>
                        <input className="in" id="nome" type="text" maxLength={20} placeholder={t.create_namePlaceholder} value={name} onChange={e => setName(e.target.value)} required />
                    </div>
                    <div className="campo">
                        <span className="lb">{t.create_players}</span>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                            {[2, 3, 4].map(n => (
                                <button key={n} type="button" className={`bt ${n === count ? 'p' : ''}`} aria-pressed={n === count} onClick={() => setCount(n)} style={{ minHeight: 88, fontSize: 40 }}>{n}</button>
                            ))}
                        </div>
                    </div>
                    <div className="campo">
                        <span className="lb">{t.create_turn}</span>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                            {TURN_SECONDS_OPTIONS.map(n => (
                                <button key={n} type="button" className={`bt ${n === turnSeconds ? 'p' : ''}`} aria-pressed={n === turnSeconds} aria-label={fill(t.create_turnOption, { n })} onClick={() => setTurnSeconds(n)} style={{ minHeight: 64, fontSize: 28, textTransform: 'none' }}>{n}s</button>
                            ))}
                        </div>
                    </div>
                    <label htmlFor="hardcore" className="linha" style={{ position: 'relative', minHeight: 48, cursor: 'pointer' }}>
                        <span>
                            <span className="lb">{t.create_hardcore}</span>
                            <span className="suave" style={{ display: 'block', fontSize: 15, lineHeight: 1.3 }}>{t.create_hardcoreText}</span>
                        </span>
                        <span style={{ position: 'relative', display: 'flex' }}>
                            <input className="sw" id="hardcore" type="checkbox" checked={hardcore} onChange={e => setHardcore(e.target.checked)} /><span />
                        </span>
                    </label>
                    <label htmlFor="priv" className="linha" style={{ position: 'relative', minHeight: 48, cursor: 'pointer' }}>
                        <span className="lb">{t.lobby_locked}</span>
                        <span style={{ position: 'relative', display: 'flex' }}>
                            <input className="sw" id="priv" type="checkbox" checked={isPrivate} onChange={e => setIsPrivate(e.target.checked)} /><span />
                        </span>
                    </label>
                    {isPrivate && <input className="in" aria-label={t.create_password} type="text" autoComplete="off" maxLength={10} placeholder={t.create_passwordPlaceholder} value={password} onChange={e => setPassword(e.target.value)} required />}
                    {failed && <div className="pn erro" role="alert">{t.ui_unknownError}</div>}
                    <button type="submit" className="bt p g" disabled={busy}>{busy ? t.create_submitting : t.create_submit}</button>
                </form>
            </main>
        </Scene>
    );
};
