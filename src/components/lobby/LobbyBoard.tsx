import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BOARD_MATRIX } from '../../game/constants';
import type { BoardState, Player, Team } from '../../types/game.types';
import { BoardDemo } from '../board3d';
import type { Insets } from '../board3d';
import { FloatingBoard } from '../FloatingBoard';

// Tabuleiro parado: aparece na hora e fica no lugar do 3D enquanto ele carrega, ou sempre, se não houver WebGL.
const SHOW: Record<Team, number[][]> = {
    red: [[2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [8, 3]],
    blue: [[3, 7], [4, 7], [5, 7], [6, 3], [7, 7]],
    green: [[1, 5], [4, 3], [5, 2], [7, 5], [8, 8]],
};
const SHOW_WIN = SHOW.red.slice(0, 5).map(([row, col]) => ({ row, col }));
const SHOW_PLAYER: Player = { id: 1, name: '', team: 'red', hand: [] };
const FADE_MS = 900;

/** Tabuleiro da tela inicial: joga sozinho, atrás do logo e dos botões. */
export const LobbyBoard: React.FC = React.memo(() => {
    const free = useRef<HTMLDivElement>(null);
    const [insets, setInsets] = useState<Insets>();
    const [load, setLoad] = useState(false);
    const [ready, setReady] = useState(false);
    const [still, setStill] = useState(true);

    const board: BoardState = useMemo(() => {
        const cells: BoardState = BOARD_MATRIX.map(line => line.map(card => ({ card, owner: null, isLocked: false })));
        (Object.keys(SHOW) as Team[]).forEach(team => SHOW[team].forEach(([r, c]) => { cells[r][c].owner = team; }));
        return cells;
    }, []);

    useLayoutEffect(() => {
        const el = free.current;
        const area = el?.parentElement;
        if (!el || !area) return;
        const measure = () => setInsets({
            top: el.offsetTop,
            left: el.offsetLeft,
            right: area.clientWidth - el.offsetLeft - el.offsetWidth,
            bottom: area.clientHeight - el.offsetTop - el.offsetHeight,
        });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        observer.observe(area);
        return () => observer.disconnect();
    }, []);

    // O 3D só começa a baixar com a tela já aberta, para não atrasar os botões.
    useEffect(() => {
        if (!window.requestIdleCallback) {
            const id = setTimeout(() => setLoad(true), 600);
            return () => clearTimeout(id);
        }
        const id = window.requestIdleCallback(() => setLoad(true), { timeout: 2000 });
        return () => window.cancelIdleCallback(id);
    }, []);

    useEffect(() => {
        if (!ready) return;
        const id = setTimeout(() => setStill(false), FADE_MS);
        return () => clearTimeout(id);
    }, [ready]);

    return (
        <div className="lobby-tab" aria-hidden="true" inert>
            <div ref={free} className="lobby-livre" style={{ opacity: ready ? 0 : 1, transition: `opacity ${FADE_MS}ms` }}>
                {still && <FloatingBoard board={board} currentPlayer={SHOW_PLAYER} selectedCard={null} winningCells={SHOW_WIN} onCellClick={() => undefined} />}
            </div>
            {load && insets && (
                <div style={{ position: 'absolute', inset: 0, opacity: ready ? 1 : 0, transition: `opacity ${FADE_MS}ms` }}>
                    <BoardDemo insets={insets} onReady={() => setReady(true)} />
                </div>
            )}
        </div>
    );
});
