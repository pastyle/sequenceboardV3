import React from 'react';
import type { Team } from '../types/game.types';
import { TEAM_LOOK } from './pieces';
import { towerPaths } from './towerPaths';

interface TowerProps {
    team: Team;
    size: number;
    height: number;
    flat?: boolean;
    stroke?: number;
    ringColor?: string;
    rising?: boolean;
}

/** Torre de luz, para usar dentro de um <svg>. */
export const Tower: React.FC<TowerProps> = ({ team, size, height, flat = false, stroke = 2.5, ringColor, rising }) => {
    const p = towerPaths(team, size, height, flat);
    const look = TEAM_LOOK[team];
    return (
        <>
            <path
                d={p.body}
                fill={flat ? `${look.main}66` : `url(#beam-${team})`}
                style={rising ? { transformOrigin: '0px 0px', animation: 'sobe 0.6s ease-out 1' } : undefined}
            />
            <path d={p.ring} fill="none" stroke={ringColor ?? look.main} strokeWidth={stroke} />
            <path d={p.core} fill={look.light} />
            {p.detail && <path d={p.detail} fill="none" stroke={look.light} strokeOpacity={0.85} strokeWidth={stroke * 0.8} strokeLinecap="round" />}
        </>
    );
};

/** Degradês usados pelos desenhos. Fica uma vez só na página. */
export const SvgDefs: React.FC = () => (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
            {(Object.keys(TEAM_LOOK) as Team[]).map(team => (
                <linearGradient key={team} id={`beam-${team}`} x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0" stopColor={team === 'red' ? TEAM_LOOK.red.light : TEAM_LOOK[team].main} stopOpacity="0.95" />
                    <stop offset="0.3" stopColor={TEAM_LOOK[team].main} stopOpacity="0.8" />
                    <stop offset="1" stopColor={TEAM_LOOK[team].main} stopOpacity="0" />
                </linearGradient>
            ))}
            <linearGradient id="slab-left" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3A1FA8" /><stop offset="1" stopColor="#00D8F0" /></linearGradient>
            <linearGradient id="slab-right" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4A1AA0" /><stop offset="1" stopColor="#FF6FB0" /></linearGradient>
            <linearGradient id="slab-top" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3B2A9C" /><stop offset="1" stopColor="#4B1F86" /></linearGradient>
            <radialGradient id="glow"><stop offset="0" stopColor="#8A3DFF" stopOpacity="0.75" /><stop offset="1" stopColor="#8A3DFF" stopOpacity="0" /></radialGradient>
        </defs>
    </svg>
);

interface SlabProps { cx: number; cy: number; hw: number; hh: number; depth: number }

/** Mesa isométrica, para usar dentro de um <svg>. */
export const Slab: React.FC<SlabProps> = ({ cx, cy, hw, hh, depth }) => (
    <>
        <path d={`M${cx - hw} ${cy}L${cx} ${cy + hh}V${cy + hh + depth}L${cx - hw} ${cy + depth}Z`} fill="url(#slab-left)" />
        <path d={`M${cx + hw} ${cy}L${cx} ${cy + hh}V${cy + hh + depth}L${cx + hw} ${cy + depth}Z`} fill="url(#slab-right)" />
        <path d={`M${cx} ${cy - hh}L${cx + hw} ${cy}L${cx} ${cy + hh}L${cx - hw} ${cy}Z`} fill="url(#slab-top)" stroke="rgba(255,255,255,0.35)" />
    </>
);
