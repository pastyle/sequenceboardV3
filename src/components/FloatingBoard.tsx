import React, { useLayoutEffect, useRef, useState } from 'react';
import type { BoardState, CellPosition, Player, Team } from '../types/game.types';
import type { Move } from '../types/firebase';
import { isValidMove } from '../game/rules';
import { fill, useLanguage } from '../i18n';
import { pieceInfo, pieceName, TEAM_LOOK } from '../ui/pieces';
import { Tower } from '../ui/Tower';
import { useRemoval } from '../ui/useRemoval';

export type BoardView = '3d' | 'cima';

export interface GameBoardProps {
    board: BoardState;
    currentPlayer: Player;
    selectedCard: string | null;
    previewCard?: string | null;
    lastMove?: Move;
    winningCells: CellPosition[];
    onCellClick: (row: number, col: number) => void;
    vista?: BoardView;
}

// Medidas do protótipo (tela de 1440 x 900). "box" é o pedaço que precisa caber no espaço disponível.
const BOX = {
    '3d': { cx: 720, cy: 372, w: 1090, h: 690 },
    cima: { cx: 720, cy: 401, w: 652, h: 652 },
};
const PLANE = {
    '3d': 'translateY(0px) rotateX(56.1deg) rotateZ(45deg) scale(1)',
    cima: 'translateY(22.65px) rotateX(0deg) rotateZ(0deg) scale(0.8406)',
};
const EASE = '0.7s cubic-bezier(0.3, 0.7, 0.2, 1)';

const SHARDS = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const distance = 170 + ((i * 67) % 260);
    return { size: 14 + ((i * 5) % 22), dx: Math.round(Math.cos(angle) * distance), dy: Math.round(Math.sin(angle) * distance * 0.7 + 90) };
});

/** Tabuleiro flutuante em CSS. Cede o lugar ao Board3D quando ele chegar e recebe as mesmas props. */
export const FloatingBoard: React.FC<GameBoardProps> = ({
    board, currentPlayer, selectedCard, previewCard, lastMove, winningCells, onCellClick, vista = '3d'
}) => {
    const { t } = useLanguage();
    const holder = useRef<HTMLDivElement>(null);
    const [space, setSpace] = useState({ w: 0, h: 0 });
    const [turning, setTurning] = useState(false);
    const [seenView, setSeenView] = useState(vista);
    const removal = useRemoval(lastMove);
    const flat = vista === 'cima';
    const box = BOX[vista];

    if (vista !== seenView) {
        setSeenView(vista);
        setTurning(true);
    }

    useLayoutEffect(() => {
        const el = holder.current;
        if (!el) return;
        const measure = () => setSpace({ w: el.clientWidth, h: el.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const scale = Math.min(space.w / box.w, space.h / box.h, 1.3);
    const card = selectedCard || previewCard || null;
    const position = (r: number, c: number) =>
        flat ? { x: 720 + (c - 4.5) * 61.7, y: 123 + r * 61.7 } : { x: 720 + (c - r) * 52, y: 117 + (c + r) * 29 };
    const isWin = (r: number, c: number) => winningCells.some(p => p.row === r && p.col === c);

    const cells: React.ReactNode[] = [];
    const towers: React.ReactNode[] = [];

    board.forEach((line, r) => line.forEach((cell, c) => {
        const info = pieceInfo(cell.card);
        const corner = info.kind !== 'shape';
        const move = card ? isValidMove(card, r, c, board, currentPlayer.team) : { isValid: false, type: undefined };
        const owner = cell.owner;

        let background = corner ? '#8B7BE8' : `linear-gradient(135deg, ${info.shape.floor}, #150C40 90%)`;
        let border = corner ? 'rgba(255,255,255,0.5)' : `${info.shape.color}55`;
        let stroke = corner ? '#1D1147' : info.shape.color;
        let text = '#FFFFFF';
        if (owner) background = `rgba(${TEAM_LOOK[owner].rgb},0.34)`;
        if (move.isValid && move.type === 'place') {
            background = corner ? '#FFFFFF' : info.shape.color;
            border = '#FFFFFF';
            stroke = text = '#1D1147';
        }
        if (move.isValid && move.type === 'remove') background = border = '#FFFFFF';
        if (owner && isWin(r, c)) {
            background = `rgba(${TEAM_LOOK[owner].rgb},0.85)`;
            border = '#FFFFFF';
        }

        const lift = !corner && info.shape.name === 'shape_triangle' ? 7 : 0;
        const status = owner ? fill(t.game_cellTower, { team: t[`team_${owner}`] }) : t.game_cellFree;
        cells.push(
            <button
                key={`${r}-${c}`}
                type="button"
                className={`cz ${move.isValid ? 'pulsa' : ''}`}
                aria-label={`${pieceName(cell.card, t)}, ${status}`}
                onClick={() => onCellClick(r, c)}
                style={{ border: `1px solid ${border}`, background }}
            >
                <svg aria-hidden="true" width="71" height="71" viewBox="-50 -50 100 100" style={{ display: 'block', transform: `rotate(${flat ? 0 : -45}deg)`, transition: 'transform 0.7s' }}>
                    <path
                        d={corner ? 'M0 -26L26 0L0 26L-26 0Z' : info.shape.path}
                        fill={stroke} fillOpacity={0.14} stroke={stroke}
                        strokeOpacity={owner && !corner ? 0.45 : 1} strokeWidth={corner ? 5 : 3.6} strokeLinejoin="round"
                    />
                    {!corner && !owner && (
                        <text transform={`translate(0 ${lift + (flat ? 14 : 18)}) scale(${flat ? '0.95 0.95' : '0.92 1.25'})`} textAnchor="middle" fontFamily="'Exo 2', sans-serif" fontSize="42" fontWeight="600" fill={text}>
                            {info.number}
                        </text>
                    )}
                </svg>
            </button>
        );

        if (owner) {
            const p = position(r, c);
            const latest = lastMove?.type === 'place' && lastMove.position.r === r && lastMove.position.c === c;
            towers.push(
                // A chave muda com o dono, para a torre subir de novo quando a casa é retomada.
                <svg
                    key={`${r}-${c}-${owner}`} aria-hidden="true" width="120" height="200" viewBox="-60 -150 120 200"
                    style={{ position: 'absolute', left: p.x - 60, top: p.y - 150, zIndex: r + c + 1, overflow: 'visible', pointerEvents: 'none', transition: turning ? `left ${EASE}, top ${EASE}` : 'none' }}
                >
                    <Tower team={owner} size={27} height={isWin(r, c) ? 135 : 58} flat={flat} stroke={latest ? 4 : 2.6} ringColor={latest ? '#FFFFFF' : undefined} rising={latest} />
                </svg>
            );
        }
    }));

    return (
        <div ref={holder} style={{ position: 'absolute', inset: 0 }}>
            <div
                onTransitionEnd={() => setTurning(false)}
                style={{
                    position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, visibility: space.w ? 'visible' : 'hidden',
                    transform: `scale(${scale}) translate(${-box.cx}px, ${-box.cy}px)`, transformOrigin: '0 0', transition: turning ? `transform ${EASE}` : 'none',
                }}
            >
                <div className={removal ? 'treme' : ''} style={{ position: 'absolute', width: 1440, height: 760, transformOrigin: '720px 378px' }}>
                    <svg aria-hidden="true" width="1440" height="900" style={{ position: 'absolute', overflow: 'visible', pointerEvents: 'none' }}>
                        <ellipse cx="720" cy="450" rx="660" ry="300" fill="url(#glow)" />
                    </svg>
                    <div style={{ position: 'absolute', left: 339, top: -3, width: 762, height: 762, transform: PLANE[vista], transformStyle: 'preserve-3d', transition: `transform ${EASE}` }}>
                        <div aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: -40, width: 762, height: 40, transformOrigin: 'top', transform: 'rotateX(-90deg)', background: 'linear-gradient(90deg, #3A1FA8, #00D8F0)' }} />
                        <div aria-hidden="true" style={{ position: 'absolute', top: 0, right: -40, width: 40, height: 762, transformOrigin: 'left', transform: 'rotateY(90deg)', background: 'linear-gradient(0deg, #FF6FB0, #4A1AA0)' }} />
                        <div style={{ position: 'absolute', inset: 0, padding: 14, background: '#24135F', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.4)', display: 'grid', gridTemplateColumns: 'repeat(10, 73.4px)', gridAutoRows: '73.4px' }}>
                            {cells}
                        </div>
                    </div>
                    {towers}
                </div>
                {removal && <Blast team={removal.team} {...position(removal.row, removal.col)} />}
            </div>
        </div>
    );
};

/** Raio, estilhaços e torre voando na casa atingida. */
const Blast: React.FC<{ team: Team; x: number; y: number }> = ({ team, x, y }) => (
    <div aria-hidden="true" style={{ position: 'absolute', zIndex: 50, pointerEvents: 'none' }}>
        <svg width="200" height={Math.max(y, 0) + 200} viewBox="0 0 200 100" preserveAspectRatio="none" style={{ position: 'absolute', left: x - 100, top: -200, overflow: 'visible', opacity: 0, animation: 'raio 3s linear 1' }}>
            <path d="M150 -4L70 38L112 44L52 70L98 74L100 100L132 66L92 60L150 32L112 28L184 -4Z" fill="#FFD166" stroke="#FFFFFF" strokeWidth="5" vectorEffect="non-scaling-stroke" />
        </svg>
        <svg width="160" height="90" viewBox="-80 -45 160 90" style={{ position: 'absolute', left: x - 80, top: y - 45, overflow: 'visible', opacity: 0, animation: 'onda 3s ease-out 1' }}>
            <ellipse rx="60" ry="33" fill="none" stroke="#FFFFFF" strokeWidth="5" />
            <ellipse rx="44" ry="24" fill="none" stroke="#FF3D7F" strokeWidth="7" />
        </svg>
        {SHARDS.map((s, i) => (
            <div key={i} style={{ position: 'absolute', left: x, top: y, width: s.size, height: s.size, clipPath: 'polygon(50% 0, 100% 80%, 15% 100%)', background: TEAM_LOOK[team].main, opacity: 0, animation: 'caco 3s cubic-bezier(0.1, 0.7, 0.4, 1) 1', '--dx': `${s.dx}px`, '--dy': `${s.dy}px` } as React.CSSProperties} />
        ))}
        <svg width="120" height="200" viewBox="-60 -150 120 200" style={{ position: 'absolute', left: x - 60, top: y - 150, overflow: 'visible', opacity: 0, transformOrigin: '60px 130px', animation: 'voa 3s cubic-bezier(0.3, 0.2, 0.7, 1) 1' }}>
            <Tower team={team} size={32} height={66} stroke={4} />
            <path d="M-13 -34L-5 -26M-5 -34L-13 -26M5 -34L13 -26M13 -34L5 -26" stroke="#160B40" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="0" cy="-13" rx="5" ry="6" fill="#160B40" />
        </svg>
    </div>
);
