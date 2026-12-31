import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardState, CellPosition, Player } from '../../types/game.types';
import { isValidMove } from '../../game/rules';
import type { BoardEngine, Insets, RemovalInfo, ValidMove, Vista } from './engine';
import { SHAPES, TEAM_STYLE, cardFace } from './theme';

export interface Board3DProps {
    board: BoardState;
    currentPlayer: Player;
    selectedCard: string | null;
    previewCard?: string | null;
    lastMove?: { position: { r: number; c: number }; type?: 'place' | 'remove' };
    winningCells: CellPosition[];
    /** Modo hardcore: nada no tabuleiro indica onde a peça escolhida entra. */
    hardcore?: boolean;
    onCellClick: (row: number, col: number) => void;

    /** Vista do tabuleiro. Sem ela, telas estreitas abrem de cima e as outras em 3D. */
    vista?: Vista;
    /** Pixels ocupados pela interface em volta. Os efeitos continuam usando a área toda. */
    insets?: Insets;
    /** Avisa quando uma torre é removida, com o ponto da casa em pixels dentro do componente. */
    onRemoval?: (info: RemovalInfo) => void;
    /** A cada valor novo, a câmera volta suavemente à posição inicial. */
    resetCamera?: number;
    /** A câmera saiu da posição inicial (true) ou voltou para ela (false). */
    onCameraMove?: (moved: boolean) => void;
    /** Texto de cada casa para leitores de tela, caso precise de outro idioma. */
    describeCell?: (card: string, owner: Player['team'] | null, valid: ValidMove) => string;
    className?: string;
    style?: React.CSSProperties;
    /** Só para medir desempenho na demonstração. */
    onFrame?: (ms: number, drawCalls: number) => void;
}

const OWNER_TEXT = { red: 'torre rosa', blue: 'torre azul', green: 'torre verde' };

const describe: NonNullable<Board3DProps['describeCell']> = (card, owner, valid) =>
    [cardFace(card).label, owner ? OWNER_TEXT[owner] : 'livre', valid === 'place' && 'pode jogar aqui', valid === 'remove' && 'pode remover']
        .filter(Boolean).join(', ');

const REDUCED = '(prefers-reduced-motion: reduce)';

const HIDDEN: React.CSSProperties = {
    position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap',
};
const PLAIN: React.CSSProperties = {
    position: 'absolute', inset: 0, margin: 'auto', width: 'min(100%, 560px)', aspectRatio: '1', maxHeight: '100%',
    display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 2,
};

export const Board3D: React.FC<Board3DProps> = ({
    board, currentPlayer, selectedCard, previewCard, lastMove, winningCells, hardcore = false, onCellClick,
    vista, insets, onRemoval, resetCamera, onCameraMove, describeCell = describe, className, style, onFrame,
}) => {
    const host = useRef<HTMLDivElement>(null);
    const grid = useRef<HTMLDivElement>(null);
    const [engine, setEngine] = useState<BoardEngine | null>(null);
    const [failed, setFailed] = useState(false);
    const [narrow, setNarrow] = useState(false);
    const [cursor, setCursor] = useState(0);
    const shownVista = vista ?? (narrow ? 'cima' : '3d');

    const card = selectedCard || previewCard || null;
    const team = currentPlayer.team;
    const valid = useMemo(() => board.flatMap((row, r) => row.map((_, c): ValidMove => {
        if (!card || hardcore) return null;
        const move = isValidMove(card, r, c, board, team);
        return move.isValid ? move.type ?? null : null;
    })), [board, card, team, hardcore]);
    // Sem as casas válidas, o toque no corpo de uma torre ainda precisa contar como toque nela.
    const anyTower = hardcore && !!card && cardFace(card).kind === 'minus';

    const { top, right, bottom, left } = insets ?? {};
    const latest = useRef({ onCellClick, onRemoval, onCameraMove, onFrame, vista: shownVista, insets: { top, right, bottom, left } });
    useEffect(() => {
        latest.current = { onCellClick, onRemoval, onCameraMove, onFrame, vista: shownVista, insets: { top, right, bottom, left } };
    });

    useEffect(() => {
        const element = host.current;
        if (!element) return;
        const observer = new ResizeObserver(() => setNarrow(element.clientWidth < 640 && element.clientHeight > element.clientWidth));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    // O Three.js é baixado só quando a partida abre, sem pesar no lobby.
    useEffect(() => {
        const element = host.current;
        if (!element) return;
        let alive = true;
        let made: BoardEngine | null = null;
        const motion = window.matchMedia(REDUCED);
        const onMotion = () => made?.setReducedMotion(motion.matches);
        import('./engine').then(({ BoardEngine }) => {
            if (!alive) return;
            made = new BoardEngine(element, {
                vista: latest.current.vista,
                insets: latest.current.insets,
                reducedMotion: motion.matches,
                onCell: (r, c) => latest.current.onCellClick(r, c),
                onRemoval: info => latest.current.onRemoval?.(info),
                onCameraMove: moved => latest.current.onCameraMove?.(moved),
                onFrame: (ms, calls) => latest.current.onFrame?.(ms, calls),
            });
            motion.addEventListener('change', onMotion);
            setEngine(made);
        }).catch(error => {
            console.error('Board3D: sem WebGL, usando o tabuleiro simples.', error);
            if (alive) setFailed(true);
        });
        return () => {
            alive = false;
            motion.removeEventListener('change', onMotion);
            made?.dispose();
            setEngine(null);
        };
    }, []);

    const lastRow = lastMove?.position?.r;
    const lastCol = lastMove?.position?.c;
    const lastRemoved = lastMove?.type === 'remove';
    useEffect(() => {
        engine?.update({
            board, valid, anyTower, winningCells,
            lastMove: lastRow === undefined || lastCol === undefined ? undefined : { row: lastRow, col: lastCol, removed: lastRemoved },
        });
    }, [engine, board, valid, anyTower, winningCells, lastRow, lastCol, lastRemoved]);

    useEffect(() => { engine?.setVista(shownVista); }, [engine, shownVista]);
    useEffect(() => { engine?.resetCamera(); }, [engine, resetCamera]);
    useEffect(() => { engine?.setInsets({ top, right, bottom, left }); }, [engine, top, right, bottom, left]);

    const onKeyDown = (event: React.KeyboardEvent) => {
        const zoom = { '+': 1.25, '=': 1.25, '-': 0.8 }[event.key];
        if (zoom) { engine?.zoomBy(zoom); return; }
        if (event.key === '0') { engine?.resetCamera(); return; }
        const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
        if (!step) return;
        event.preventDefault();
        const row = Math.min(9, Math.max(0, Math.floor(cursor / 10) + step[0]));
        const col = Math.min(9, Math.max(0, cursor % 10 + step[1]));
        setCursor(row * 10 + col);
        grid.current?.querySelectorAll('button')[row * 10 + col]?.focus();
    };

    return (
        <div ref={host} className={className} style={{ position: 'relative', width: '100%', height: '100%', minHeight: 240, userSelect: 'none', ...style }}>
            {/* Botões de verdade para teclado e leitor de tela. Viram o tabuleiro visível se não houver WebGL. */}
            <div
                ref={grid}
                role="group"
                aria-label="Tabuleiro"
                style={failed ? PLAIN : HIDDEN}
                onKeyDown={onKeyDown}
                onFocus={event => {
                    const index = [...event.currentTarget.children].indexOf(event.target);
                    setCursor(index);
                    if (event.target.matches(':focus-visible')) engine?.setFocus(index);
                }}
                onBlur={() => engine?.setFocus(-1)}
            >
                {board.flatMap((row, r) => row.map((cell, c) => {
                    const index = r * 10 + c;
                    const face = cardFace(cell.card);
                    const color = face.kind === 'shape' ? SHAPES[face.shape].color : '#8B7BE8';
                    return (
                        <button
                            key={index}
                            type="button"
                            tabIndex={index === cursor ? 0 : -1}
                            aria-label={describeCell(cell.card, cell.owner, valid[index])}
                            onClick={() => onCellClick(r, c)}
                            style={failed ? {
                                minWidth: 0, padding: 0, borderRadius: 3, color: '#fff', font: "600 14px 'Exo 2', sans-serif",
                                background: cell.owner ? TEAM_STYLE[cell.owner].color : '#150C40',
                                border: `2px solid ${valid[index] ? '#fff' : color}`,
                            } : undefined}
                        >
                            {face.kind === 'shape' ? face.number : ''}
                        </button>
                    );
                }))}
            </div>
        </div>
    );
};
