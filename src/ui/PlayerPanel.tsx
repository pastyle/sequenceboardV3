import React from 'react';
import type { Player } from '../types/game.types';
import { fill, useLanguage } from '../i18n';
import { TEAM_LOOK } from './pieces';
import { Tower } from './Tower';
import { useNow } from './useNow';

interface PlayerPanelProps {
    player: Player;
    isLocal: boolean;
    /** Vitórias ou time, quando não há aviso de conexão. */
    note: string;
    /** Segundos que faltam na jogada; null quando não é a vez deste jogador. */
    seconds: number | null;
    turnLimit: number;
}

const BOT_DELAY_MS = 30000;

export const PlayerPanel: React.FC<PlayerPanelProps> = ({ player, isLocal, note, seconds, turnLimit }) => {
    const { t } = useLanguage();
    const look = TEAM_LOOK[player.team];
    const active = seconds !== null;
    const hurry = active && seconds <= 5;
    const offline = !isLocal && player.connectionStatus === 'offline' && !player.isBot;
    const now = useNow(offline);

    let status = note;
    let statusColor = '#D9D2FF';
    if (player.isBot && !player.cpu) {
        status = t.game_bot;
        statusColor = '#8DFFF4';
    } else if (offline) {
        const left = Math.ceil((BOT_DELAY_MS - (now - (player.lastSeen ?? now))) / 1000);
        status = left > 0 ? fill(t.game_dropped, { n: Math.min(left, 30) }) : t.game_droppedSoon;
        statusColor = '#FFB5C8';
    }

    return (
        <section
            className={`pn placar ${hurry ? 'pulsa' : ''}`}
            aria-label={player.name}
            style={{
                '--b': active ? look.gradient : 'linear-gradient(160deg, #6A56DB, #2E2180)',
                '--in': active ? look.panel : 'linear-gradient(180deg, #2A1A78, #150B48)',
                ...(hurry ? { animationDuration: '0.6s' } : {}),
            } as React.CSSProperties}
        >
            <svg aria-hidden="true" width="104" height="104" viewBox="-52 -52 104 104" style={{ flex: 'none' }}>
                <path d="M0 -46L46 0L0 46L-46 0Z" fill="#0D0636" stroke="#4A3BA8" strokeWidth="6" />
                {active && (
                    <path d="M0 -46L46 0L0 46L-46 0Z" fill="none" stroke={hurry ? '#FF5C7A' : '#00FFE9'} strokeWidth="6" pathLength={100} strokeDasharray={`${(seconds / turnLimit) * 100} 100`} />
                )}
                <g transform="translate(0 19)"><Tower team={player.team} size={21} height={42} /></g>
            </svg>
            <div className="placar-info">
                <div className="nome">{isLocal ? t.wait_you : player.name}</div>
                <small style={{ color: statusColor }}>{status}</small>
            </div>
            {active && <span className="placar-seg" style={{ color: hurry ? '#FFB5C8' : '#FFFFFF' }}>{Math.ceil(seconds)}</span>}
        </section>
    );
};
