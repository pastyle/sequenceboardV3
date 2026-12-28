import { BOARD_MATRIX } from '../../game/constants';
import type { BoardState, CellPosition, Team } from '../../types/game.types';
import type { Director, SceneState, Shot, ValidMove } from './engine';
import { TEAM_ORDER } from './theme';

/** Uma partida inventada, em ciclo, filmada num único plano contínuo. Tudo roda no navegador, sem Firebase. */

type Cell = readonly [row: number, col: number];
interface Beat { at: number; run: () => void }

/** Segundos que a câmera leva para alcançar o destino. Menor que isso, o movimento fica brusco. */
const DRIFT = 1.1;
/** Balanço lento do giro, em graus e em segundos por volta. Não recomeça de uma partida para a outra. */
const SWAY = 17;
const SWAY_SECONDS = 38;
/** A mesma pose da vista 3D da partida, para a entrada emendar com o tabuleiro reserva. */
const WIDE = { zoom: 1, tilt: 33.9, x: 0, z: 0 };
type Aim = typeof WIDE;

/** Onde a sequência vencedora de cada rodada acontece: início e direção. */
const LINES: readonly { start: Cell; step: Cell }[] = [
    { start: [5, 3], step: [0, 1] },
    { start: [2, 2], step: [1, 1] },
    { start: [3, 6], step: [1, 0] },
    { start: [3, 7], step: [1, -1] },
];

const isCorner = (r: number, c: number) => (r === 0 || r === 9) && (c === 0 || c === 9);
/** Centro da casa no mundo 3D. */
const spot = ([r, c]: Cell) => ({ x: c - 4.5, z: r - 4.5 });

export class Showcase implements Director {
    private readonly push: (state: SceneState) => void;
    private round = 0;
    private beats: Beat[] = [];
    private time = 0;
    private clock = 0;
    private aim: Aim = { ...WIDE };
    private near: Aim = { ...WIDE };
    private eye: Aim = { ...WIDE };
    private beat = 0;

    private owners: (Team | null)[] = [];
    private valid: ValidMove[] = [];
    private win: CellPosition[] = [];
    private last: SceneState['lastMove'];
    private line: Cell[] = [];

    constructor(push: (state: SceneState) => void) {
        this.push = push;
        this.film();
    }

    /** Chamado a cada quadro com o tempo que passou. Avança a partida e devolve a câmera. */
    frame(seconds: number): Shot {
        this.time += seconds;
        this.clock += seconds;
        while (this.beat < this.beats.length && this.beats[this.beat].at <= this.time) this.beats[this.beat++].run();
        if (this.beat >= this.beats.length) { this.round++; this.film(); }
        // A câmera persegue o destino em dois passos: arranca e para devagar, e nunca pula.
        const k = 1 - Math.exp(-seconds / DRIFT);
        for (const key of ['zoom', 'tilt', 'x', 'z'] as const) {
            this.near[key] += (this.aim[key] - this.near[key]) * k;
            this.eye[key] += (this.near[key] - this.eye[key]) * k;
        }
        const wake = 1 - Math.exp(-this.clock / 3);
        return { ...this.eye, turn: 45 + SWAY * wake * Math.sin(this.clock / SWAY_SECONDS * 2 * Math.PI) };
    }

    /** Cena parada, para quem pediu menos movimento. */
    still() {
        const [winner, rival, third] = TEAM_ORDER;
        this.line.forEach(cell => this.set(cell, winner));
        for (let i = 0; i < 5; i++) { this.fill(rival); this.fill(third); }
        this.win = this.line.map(([row, col]) => ({ row, col }));
        this.send();
    }

    private film() {
        this.owners = new Array<Team | null>(100).fill(null);
        this.valid = new Array<ValidMove>(100).fill(null);
        this.win = [];
        this.last = undefined;
        this.time = this.beat = 0;

        const n = this.round;
        const team = (k: number) => TEAM_ORDER[(n + k) % 3];
        const [winner, rival, third] = [team(0), team(1), team(2)];
        const { start, step } = LINES[n % LINES.length];
        this.line = [0, 1, 2, 3, 4].map((i): Cell => [start[0] + step[0] * i, start[1] + step[1] * i]);
        const gap = n % 2 ? 3 : 1;
        const target = this.line[gap];
        const [a, b, c, d] = this.line.filter((_, i) => i !== gap);
        const heart = spot(this.line[2]);
        const goal = spot(target);
        const look = (zoom: number, tilt: number, at = { x: 0, z: 0 }) => () => { this.aim = { zoom, tilt, x: at.x, z: at.z }; };
        const place = (cell: Cell, owner: Team) => () => this.play(cell, owner);
        const extra = (owner: Team, near?: { x: number; z: number }) => () => { this.fill(owner, near); this.send(); };
        const half = { x: goal.x * 0.6, z: goal.z * 0.6 };

        const script: [at: number, run: () => void][] = [
            // O tabuleiro inteiro, com as primeiras torres
            [0, () => this.send()],
            [0.6, place(a, winner)], [1.3, extra(rival)], [2, extra(third)], [2.7, extra(winner)], [3.4, extra(rival)],
            // Chega perto da linha que vai nascer
            [3, look(1.6, 31, heart)],
            [4.1, extra(third)], [4.8, place(b, winner)], [5.5, extra(rival, heart)], [6.2, extra(third, heart)],
            [6.9, place(c, winner)], [7.6, extra(rival, heart)], [8.3, extra(third)],
            // O rival fecha o caminho
            [8, look(1.95, 30, goal)],
            [9, place(d, winner)], [10.2, place(target, rival)],
            // Abre espaço para o raio, e a torre voa
            [10.6, look(1.4, 34, half)],
            [11.4, () => this.light(target, 'remove')], [12.6, () => this.strike(target)],
            // Volta para a casa que falta
            [14.6, look(2.05, 30, goal)],
            [15.6, () => this.light(target, 'place')],
            [17.2, () => { this.win = this.line.map(([row, col]) => ({ row, col })); this.play(target, winner); }],
            // Cinco em linha: afasta devagar, e as torres saem para a próxima partida
            [18.6, look(1.5, 33, heart)], [20.6, look(WIDE.zoom, WIDE.tilt)],
            [22.6, () => { this.win = []; this.last = undefined; this.send(); }],
            ...Array.from({ length: 19 }, (_, i): [number, () => void] => [22.8 + i * 0.09, () => this.leave(i)]),
            [25.2, () => undefined],
        ];
        this.beats = script.map(([at, run]) => ({ at, run })).sort((p, q) => p.at - q.at);
    }

    private set([r, c]: Cell, owner: Team | null) { this.owners[r * 10 + c] = owner; }

    private play(cell: Cell, owner: Team) {
        this.set(cell, owner);
        this.valid.fill(null);
        this.last = { row: cell[0], col: cell[1], removed: false };
        this.send();
    }

    private strike(cell: Cell) {
        this.set(cell, null);
        this.valid.fill(null);
        this.last = { row: cell[0], col: cell[1], removed: true };
        this.send();
    }

    private light([r, c]: Cell, kind: ValidMove) {
        this.valid[r * 10 + c] = kind;
        this.send();
    }

    /** Uma diagonal do tabuleiro se despede por vez. */
    private leave(diagonal: number) {
        let changed = false;
        for (let r = 0; r < 10; r++) {
            const c = diagonal - r;
            if (c < 0 || c > 9 || !this.owners[r * 10 + c]) continue;
            this.owners[r * 10 + c] = null;
            changed = true;
        }
        if (changed) this.send();
    }

    /** Põe uma torre numa casa livre qualquer, sem invadir a sequência nem fechar outra. */
    private fill(owner: Team, near?: { x: number; z: number }) {
        const free: Cell[] = [];
        for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) {
            if (this.owners[r * 10 + c] || isCorner(r, c) || this.line.some(([lr, lc]) => lr === r && lc === c)) continue;
            if (near && Math.hypot(c - 4.5 - near.x, r - 4.5 - near.z) > 2.6) continue;
            if (this.longest(r, c, owner) < 4) free.push([r, c]);
        }
        const cell = free[Math.floor(Math.random() * free.length)];
        if (!cell) return;
        this.set(cell, owner);
        this.last = { row: cell[0], col: cell[1], removed: false };
    }

    private longest(r: number, c: number, owner: Team) {
        const run = (dr: number, dc: number) => {
            let count = 0;
            for (let i = 1; i < 5; i++) {
                const y = r + dr * i, x = c + dc * i;
                if (y < 0 || y > 9 || x < 0 || x > 9 || this.owners[y * 10 + x] !== owner) break;
                count++;
            }
            return count;
        };
        return 1 + Math.max(run(0, 1) + run(0, -1), run(1, 0) + run(-1, 0), run(1, 1) + run(-1, -1), run(1, -1) + run(-1, 1));
    }

    private send() {
        const board: BoardState = BOARD_MATRIX.map((row, r) => row.map((card, c) => ({ card, owner: this.owners[r * 10 + c], isLocked: false })));
        this.push({ board, valid: [...this.valid], winningCells: this.win, lastMove: this.last });
    }
}
