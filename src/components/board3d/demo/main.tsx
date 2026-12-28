/* eslint-disable react-refresh/only-export-components */
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { BoardState, CellPosition, Player, Team } from '../../../types/game.types';
import { BOARD_MATRIX } from '../../../game/constants';
import { isValidMove } from '../../../game/rules';
import { checkWin } from '../../../game/sequence';
import { Board3D, BoardDemo, SHAPES, cardFace } from '..';
import { TILE_FLOOR } from '../theme';
import { PieceFace } from '../../../ui/PieceFace';
import { pieceInfo } from '../../../ui/pieces';
import type { Vista } from '..';
import './demo.css';

/** Demonstração com dados falsos. Não importa nada do Firebase. */

type Place = [number, number];
const START: Record<Team, Place[]> = {
    red: [[2, 2], [2, 3], [2, 4], [2, 5], [6, 6]],
    blue: [[3, 7], [4, 7], [5, 7], [6, 3], [8, 4]],
    green: [[1, 5], [7, 5], [4, 3], [5, 2], [8, 8]],
};
const HAND = ['6♦', '10♥', 'K♠', 'J♣', 'J♠', '3♥', 'Q♣'];
const ME: Player = { id: 0, name: 'Você', team: 'red', hand: HAND };

const emptyBoard = (): BoardState => BOARD_MATRIX.map(row => row.map(card => ({ card, owner: null, isLocked: false })));
const withOwner = (board: BoardState, r: number, c: number, owner: Team | null): BoardState =>
    board.map((row, i) => i !== r ? row : row.map((cell, j) => j !== c ? cell : { ...cell, owner }));
const startBoard = () => (Object.keys(START) as Team[]).reduce(
    (board, team) => START[team].reduce((b, [r, c]) => withOwner(b, r, c, team), board), emptyBoard());

interface Table {
    board: BoardState;
    last?: { position: { r: number; c: number }; type: 'place' | 'remove' };
    win: CellPosition[];
}

function Piece({ code, on, onClick }: { code: string; on: boolean; onClick: () => void }) {
    const face = cardFace(code);
    const info = pieceInfo(code);
    const shape = face.kind === 'shape' ? SHAPES[face.shape] : null;
    return (
        <button
            className="peca" aria-pressed={on} aria-label={face.label} onClick={onClick}
            style={{
                borderColor: shape?.color ?? '#ffffff99',
                background: shape ? TILE_FLOOR : 'linear-gradient(135deg, #8B7BE8, #5B35B8)',
            }}
        >
            <svg viewBox="-50 -50 100 100" aria-hidden="true">
                {info.kind === 'shape'
                    ? <PieceFace shape={info.shape} number={info.number} />
                    : <path d={info.kind === 'plus' ? 'M-26 0H26M0 -26V26' : 'M-26 0H26'} stroke="#fff" strokeWidth="11" strokeLinecap="round" />}
            </svg>
        </button>
    );
}

function useSize() {
    const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
    useEffect(() => {
        const fn = () => setSize({ w: innerWidth, h: innerHeight });
        addEventListener('resize', fn);
        return () => removeEventListener('resize', fn);
    }, []);
    return size;
}

function Demo() {
    const { w, h } = useSize();
    const low = h <= 520 && w >= 600;
    const compact = w <= 900 && !low;
    const [table, setTable] = useState<Table>(() => ({ board: startBoard(), win: [] }));
    const [selected, setSelected] = useState<string | null>(null);
    const [vista, setVista] = useState<Vista>(() => innerWidth < 640 && innerHeight > innerWidth ? 'cima' : '3d');
    const [moved, setMoved] = useState(false);
    const [reset, setReset] = useState(0);
    const [tip, setTip] = useState('Escolha uma peça e toque em uma casa acesa');
    const meter = useRef<HTMLParagraphElement>(null);
    const frames = useRef<number[]>([]);
    const idle = useRef(0);

    const play = useCallback((r: number, c: number, team: Team | null) => {
        setTable(now => {
            const board = withOwner(now.board, r, c, team);
            const result = team ? checkWin(board, { row: r, col: c }, team) : null;
            return { board, last: { position: { r, c }, type: team ? 'place' : 'remove' }, win: result?.isWin ? result.sequence : [] };
        });
    }, []);

    const onCell = (r: number, c: number) => {
        if (!selected) { setTip('Escolha uma peça primeiro'); return; }
        const move = isValidMove(selected, r, c, table.board, ME.team);
        if (!move.isValid) { setTip('Essa peça não entra nesta casa'); return; }
        play(r, c, move.type === 'remove' ? null : ME.team);
        setSelected(null);
        setTip(move.type === 'remove' ? 'Já era!' : 'Torre no ar. Escolha outra peça');
    };

    const strike = () => {
        const targets = table.board.flatMap((row, r) => row.flatMap((cell, c) => cell.owner && cell.owner !== 'red' ? [[r, c]] : []));
        if (!targets.length) { setTip('Não há torre rival. Aperte Recomeçar'); return; }
        const [r, c] = targets[Math.floor(Math.random() * targets.length)];
        play(r, c, null);
        setTip('Já era!');
    };
    const win = () => {
        const board = [2, 3, 4, 5].reduce((b, c) => withOwner(b, 2, c, 'red'), withOwner(table.board, 2, 6, null));
        const next = withOwner(board, 2, 6, 'red');
        setTable({ board: next, last: { position: { r: 2, c: 6 }, type: 'place' }, win: checkWin(next, { row: 2, col: 6 }, 'red').sequence });
        setSelected(null);
        setTip('Cinco em linha!');
    };
    const crowd = () => {
        const teams: Team[] = ['red', 'blue', 'green'];
        setTable({ board: emptyBoard().map((row, r) => row.map((cell, c) => ({ ...cell, owner: teams[(r * 7 + c * 5 + Math.floor(r / 2)) % 3] }))), win: [] });
        setTip('100 torres ao mesmo tempo, para medir o desempenho');
    };
    const restart = () => { setTable({ board: startBoard(), win: [] }); setSelected(null); setTip('Escolha uma peça e toque em uma casa acesa'); };

    const onFrame = (ms: number, calls: number) => {
        const now = performance.now();
        frames.current = [...frames.current.filter(t => now - t < 1000), now];
        if (meter.current) meter.current.textContent = `${frames.current.length} quadros/s · ${ms.toFixed(1)} ms · ${calls} desenhos`;
        clearTimeout(idle.current);
        idle.current = window.setTimeout(() => { if (meter.current) meter.current.textContent = `parado, sem gastar placa de vídeo · ${calls} desenhos`; }, 400);
    };

    const insets = low ? { top: 8, bottom: 8, left: 130, right: 210 } : compact ? { top: 160, bottom: 140, left: 8, right: 8 } : { top: 84, bottom: 160, left: 32, right: 32 };
    return (
        <main className="demo">
            <svg className="fundo" aria-hidden="true">
                <defs>
                    <pattern id="g" width="104" height="58" patternUnits="userSpaceOnUse"><path d="M0 0L104 58M104 0L0 58" stroke="#A48BFF" strokeOpacity=".3" /></pattern>
                    <radialGradient id="m"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
                    <mask id="k"><rect width="100%" height="100%" fill="url(#m)" /></mask>
                </defs>
                <rect width="100%" height="100%" fill="url(#g)" mask="url(#k)" />
            </svg>
            <Board3D
                className="tabuleiro" board={table.board} currentPlayer={ME} selectedCard={selected} lastMove={table.last}
                winningCells={table.win} onCellClick={onCell} vista={vista} insets={insets} onFrame={onFrame}
                resetCamera={reset} onCameraMove={setMoved}
            />
            <header><h1>Tabuleiro 3D</h1><p>Demonstração com dados falsos</p></header>
            <div className="controles">
                <button className="b p" onClick={() => setVista(v => v === '3d' ? 'cima' : '3d')}>{vista === '3d' ? 'De cima' : 'Em 3D'}</button>
                {moved && <button className="b p" onClick={() => setReset(n => n + 1)}>Centralizar</button>}
                <button className="b" onClick={strike}>Remover torre</button>
                <button className="b" onClick={win}>Vitória</button>
                <button className="b" onClick={crowd}>Encher</button>
                <button className="b" onClick={restart}>Recomeçar</button>
            </div>
            <section className="mao" aria-label="Sua mão">
                <p role="status">{tip}</p>
                <div className="pecas">
                    {HAND.map(code => <Piece key={code} code={code} on={code === selected} onClick={() => { setSelected(s => s === code ? null : code); setTip(cardFace(code).label); }} />)}
                </div>
            </section>
            <p className="medida" ref={meter} />
        </main>
    );
}

// ?semwebgl mostra o tabuleiro reserva; ?calmo simula o aparelho com animações reduzidas.
const query = new URLSearchParams(location.search);
if (query.has('semwebgl')) HTMLCanvasElement.prototype.getContext = () => null;
if (query.has('calmo')) window.matchMedia = () => Object.assign(new EventTarget(), { matches: true }) as unknown as MediaQueryList;

/** ?inicial mostra o tabuleiro da tela inicial, com o espaço dos menus reservado. */
function Opening() {
    const { w } = useSize();
    const [ready, setReady] = useState(false);
    return (
        <main className="demo">
            <BoardDemo className="tabuleiro" insets={w > 900 ? { top: 150, bottom: 30, left: w * 0.24, right: w * 0.22 } : { top: 60, bottom: 60 }} onReady={() => setReady(true)} style={{ opacity: ready ? 1 : 0, transition: 'opacity .6s' }} />
            <header><h1>Tela inicial</h1><p>O tabuleiro joga sozinho</p></header>
        </main>
    );
}

createRoot(document.getElementById('root')!).render(<StrictMode>{query.has('inicial') ? <Opening /> : <Demo />}</StrictMode>);
