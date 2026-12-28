import { BOARD_MATRIX } from '../../game/constants';
import type { BoardState, CellPosition, Team } from '../../types/game.types';
import type { Director, SceneState, Shot, ValidMove } from './engine';
import { TEAM_ORDER } from './theme';

/** Uma partida inventada, em ciclo, filmada em planos curtos. Tudo roda no navegador, sem Firebase. */

type Cell = readonly [row: number, col: number];
interface Beat { at: number; run: () => void }
interface Take { seconds: number; from: Shot; to: Shot; beats: Beat[] }

/** Onde a sequência vencedora de cada rodada acontece: início e direção. */
const LINES: readonly { start: Cell; step: Cell }[] = [
    { start: [5, 3], step: [0, 1] },
    { start: [2, 2], step: [1, 1] },
    { start: [3, 6], step: [1, 0] },
    { start: [3, 7], step: [1, -1] },
];

const isCorner = (r: number, c: number) => (r === 0 || r === 9) && (c === 0 || c === 9);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Centro da casa no mundo 3D. */
const spot = ([r, c]: Cell) => ({ x: c - 4.5, z: r - 4.5 });

export class Showcase implements Director {
    private readonly push: (state: SceneState) => void;
    private round = 0;
    private takes: Take[] = [];
    private take = 0;
    private time = 0;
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
        let take = this.takes[this.take];
        while (this.beat < take.beats.length && take.beats[this.beat].at <= this.time) take.beats[this.beat++].run();
        if (this.time >= take.seconds) {
            this.time = 0;
            this.beat = 0;
            this.take++;
            if (this.take >= this.takes.length) { this.round++; this.film(); }
            take = this.takes[this.take];
        }
        const k = smooth(Math.min(1, this.time / take.seconds));
        const mix = (key: keyof Shot) => take.from[key] + (take.to[key] - take.from[key]) * k;
        return { zoom: mix('zoom'), tilt: mix('tilt'), turn: mix('turn'), x: mix('x'), z: mix('z') };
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
        this.take = this.time = this.beat = 0;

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
        // A cada rodada a câmera gira para o outro lado.
        const side = n % 2 ? -1 : 1;
        const shot = (zoom: number, tilt: number, turn: number, x = 0, z = 0): Shot => ({ zoom, tilt, turn: 45 + turn * side, x, z });
        const beats = (from: number, gapSeconds: number, ...runs: (() => void)[]) => runs.map((run, i) => ({ at: from + i * gapSeconds, run }));
        const place = (cell: Cell, owner: Team) => () => this.play(cell, owner);
        const extra = (owner: Team, near?: { x: number; z: number }) => () => { this.fill(owner, near); this.send(); };

        this.takes = [
            { // Abertura: o tabuleiro inteiro, com as primeiras torres
                seconds: 5, from: shot(0.86, 38, -20), to: shot(1.12, 32, 8),
                beats: [{ at: 0, run: () => this.send() }, ...beats(0.7, 0.5, place(a, winner), extra(rival), extra(third), extra(winner), extra(rival), place(b, winner), extra(third), extra(rival))],
            },
            { // Close rente ao chão, andando de lado
                seconds: 3.4, from: shot(2.3, 25, -14, heart.x - 1.6, heart.z + 1), to: shot(2.5, 27, 4, heart.x + 1.2, heart.z - 0.8),
                beats: beats(0.5, 0.8, extra(third, heart), place(c, winner), extra(rival, heart)),
            },
            { // Quase de cima, girando
                seconds: 3, from: shot(1.35, 68, 26, 0.8, 0.4), to: shot(1.6, 60, -2, heart.x * 0.5, heart.z * 0.5),
                beats: beats(0.4, 0.55, extra(third), extra(winner), extra(rival), extra(third)),
            },
            { // O rival fecha o caminho
                seconds: 2.6, from: shot(1.7, 34, 12, goal.x, goal.z), to: shot(2.2, 30, 4, goal.x, goal.z),
                beats: [
                    { at: 0.3, run: place(d, winner) },
                    { at: 1.1, run: place(target, rival) },
                    { at: 2, run: () => this.light(target, 'remove') },
                ],
            },
            { // Raio: a torre voa
                seconds: 3.5, from: shot(1.45, 31, 6, goal.x * 0.7, goal.z * 0.7), to: shot(1.2, 34, -8, goal.x * 0.4, goal.z * 0.4),
                beats: [{ at: 0.45, run: () => this.strike(target) }],
            },
            { // Close na casa que falta
                seconds: 2.4, from: shot(2.9, 28, -10, goal.x, goal.z), to: shot(2.3, 30, 2, goal.x, goal.z),
                beats: [
                    { at: 0.2, run: () => this.light(target, 'place') },
                    { at: 1.4, run: () => { this.win = this.line.map(([row, col]) => ({ row, col })); this.play(target, winner); } },
                ],
            },
            { // Cinco em linha: a câmera contorna e se afasta
                seconds: 6, from: shot(2, 27, 24, heart.x, heart.z), to: shot(1, 35, -16),
                beats: [],
            },
            { // Tabuleiro limpo, para recomeçar do mesmo ponto da abertura
                seconds: 1.6, from: shot(1, 35, -16), to: { ...shot(0.86, 38, -20), turn: 45 + 20 * side },
                beats: [{ at: 0.1, run: () => this.clear() }],
            },
        ];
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

    private clear() {
        this.owners.fill(null);
        this.win = [];
        this.last = undefined;
        this.send();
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
