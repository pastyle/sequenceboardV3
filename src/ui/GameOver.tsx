import React from 'react';
import { useLanguage } from '../i18n';
import { SHAPE_LIST } from './pieces';

const RAIN_COLORS = ['#5B74FF', '#FF3DA6', '#FF9130', '#00E5FF', '#FFD166'];
const RAIN = Array.from({ length: 26 }, (_, i) => ({
    left: `${(i * 337) % 97}%`,
    size: 22 + ((i * 7) % 26),
    path: SHAPE_LIST[i % 4].path,
    color: RAIN_COLORS[i % 5],
    animation: `cai ${3 + (i % 5) * 0.5}s linear ${((i * 0.23) % 2.4).toFixed(2)}s infinite`,
}));

interface GameOverProps {
    won: boolean;
    message: string;
    canRestart: boolean;
    onRoom: () => void;
    onRestart: () => void;
}

export const GameOver: React.FC<GameOverProps> = ({ won, message, canRestart, onRoom, onRestart }) => {
    const { t } = useLanguage();
    return (
        <>
            {won && (
                <div className="chuva" aria-hidden="true">
                    {RAIN.map((r, i) => (
                        <svg key={i} width={r.size} height={r.size} viewBox="-54 -54 108 108" style={{ left: r.left, animation: r.animation }}><path d={r.path} fill={r.color} /></svg>
                    ))}
                </div>
            )}
            <section className="fim" role="status">
                <h2 className="fim-faixa" style={{ background: won ? 'linear-gradient(100deg, #FF4FC0, #FF9A5C 55%, #FFD166)' : 'linear-gradient(100deg, #1B2FA8, #2F6BFF 55%, #3F9BFF)', textShadow: won ? '0 4px 0 #FF6FA3, 0 9px 0 #7A1470' : '0 4px 0 #6F9BFF, 0 9px 0 #10257A', textTransform: 'uppercase' }}>
                    {won ? t.end_win : t.end_lose}
                </h2>
                <p>{message}{!canRestart && ` ${t.end_waitHost}`}</p>
                <div className="botoes">
                    <button type="button" className="bt m" onClick={onRoom}>{t.end_room}</button>
                    {canRestart && <button type="button" className="bt p m" onClick={onRestart}>{t.end_again}</button>}
                </div>
            </section>
        </>
    );
};
