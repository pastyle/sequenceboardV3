import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BOARD_MATRIX } from '../../game/constants';
import type { BoardState, Player } from '../../types/game.types';
import { BoardDemo } from '../board3d';
import type { Insets } from '../board3d';
import { FloatingBoard } from '../FloatingBoard';

// Tabuleiro parado e vazio, igual ao começo da animação: aparece na hora e fica enquanto o 3D carrega, ou sempre, se não houver WebGL.
const EMPTY: BoardState = BOARD_MATRIX.map(line => line.map(card => ({ card, owner: null, isLocked: false })));
const NOBODY: Player = { id: 1, name: '', team: 'red', hand: [] };
const FADE_MS = 900;

/** Tabuleiro da tela inicial: joga sozinho, atrás do logo e dos botões. */
export const LobbyBoard: React.FC = React.memo(() => {
    const free = useRef<HTMLDivElement>(null);
    const [insets, setInsets] = useState<Insets>();
    const [load, setLoad] = useState(false);
    const [ready, setReady] = useState(false);
    const [still, setStill] = useState(true);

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
            <div ref={free} className="lobby-livre" style={{ opacity: ready ? 0 : 1, transition: `opacity ${FADE_MS / 3}ms ${FADE_MS * 2 / 3}ms` }}>
                {still && <FloatingBoard board={EMPTY} currentPlayer={NOBODY} selectedCard={null} winningCells={[]} onCellClick={() => undefined} />}
            </div>
            {load && insets && (
                <div style={{ position: 'absolute', inset: 0, opacity: ready ? 1 : 0, transition: `opacity ${FADE_MS}ms` }}>
                    <BoardDemo insets={insets} onReady={() => setReady(true)} />
                </div>
            )}
        </div>
    );
});
