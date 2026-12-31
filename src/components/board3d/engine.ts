import {
    BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, DoubleSide,
    DynamicDrawUsage, FrontSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearSRGBColorSpace, Mesh,
    MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Quaternion, RingGeometry, Scene, ShaderMaterial,
    Shape, ShapeGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { Material, Side } from 'three';
import type { BoardState, CellPosition, Team } from '../../types/game.types';
import { CORNER_FACE, createAtlas } from './atlas';
import {
    FLASH_FRAG, FLASH_VERT, FX_FRAG, FX_VERT, SHARD_FRAG, SHARD_VERT, SLAB_FRAG, SLAB_VERT,
    TILE_FRAG, TILE_VERT, TOWER_FRAG, TOWER_VERT,
} from './shaders';
import { REMOVAL_MS, RISE_MS, SHAPES, TEAM_ORDER, TEAM_STYLE, VIEW_MS, cardFace } from './theme';
import { createTowerGeometry } from './towerGeometry';

export type Vista = '3d' | 'cima';
export type ValidMove = 'place' | 'remove' | null;

/** Espaço, em pixels, ocupado pela interface em volta do tabuleiro. */
export interface Insets { top?: number; right?: number; bottom?: number; left?: number }

export interface SceneState {
    board: BoardState;
    valid: ValidMove[];
    /** O toque no corpo de qualquer torre conta como toque na casa dela, mesmo sem ela estar em `valid`. */
    anyTower?: boolean;
    winningCells: CellPosition[];
    lastMove?: { row: number; col: number; removed: boolean };
}

export interface RemovalInfo { row: number; col: number; team: Team; x: number; y: number }

/** Enquadramento de cinema: ângulos em graus, foco em casas a partir do centro. Zoom 1 mostra o tabuleiro inteiro. */
export interface Shot { zoom: number; tilt: number; turn: number; x: number; z: number }

/** Quem conduz a cena e a câmera na demonstração. */
export interface Director { frame(seconds: number): Shot }

export interface EngineOptions {
    vista: Vista;
    insets: Insets;
    reducedMotion: boolean;
    /** Só enfeite: não recebe toque nem mouse, e a remoção não tem clarão. */
    decorative?: boolean;
    maxFps?: number;
    maxRatio?: number;
    onCell?: (row: number, col: number) => void;
    onRemoval?: (info: RemovalInfo) => void;
    /** A câmera saiu da posição inicial (true) ou voltou (false). */
    onCameraMove?: (moved: boolean) => void;
    onReady?: () => void;
    onFrame?: (ms: number, drawCalls: number) => void;
}

const CELLS = 100;
const HALF = 5.19; // 10 casas mais a moldura
const THICK = 0.545;
const TOWER_HEIGHT = 0.95;
const WIN_HEIGHT = 2.33;
const WIN_STEP_MS = 110;
const WIN_GROW_MS = 700;
const FADE_MS = 260;
/** O protótipo usa casas de 73,4 px; serve para converter os movimentos dele. */
const PX = 1 / 73.4;
const TILT_3D = (33.9 * Math.PI) / 180;
const MAX_ZOOM = 3;
const TAP_SLOP = 10;
const MOUSE_SLOP = 5;
/** Quanto dá para arrastar além da borda, em partes do tabuleiro. Ele nunca sai da tela. */
const PAN_SLACK = 0.25;

type Key = readonly [number, number];

/** Valor de uma animação por pontos-chave, com passagem suave entre eles. */
function track(t: number, keys: readonly Key[]): number {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
        const [t1, v1] = keys[i];
        if (t <= t1) {
            const [t0, v0] = keys[i - 1];
            const k = (t - t0) / (t1 - t0);
            return v0 + (v1 - v0) * k * k * (3 - 2 * k);
        }
    }
    return keys[keys.length - 1][1];
}

const FLASH: Key[] = [[0.08, 0], [0.10, 0.95], [0.18, 0.15], [0.22, 0.7], [0.40, 0]];
const BOLT: Key[] = [[0.07, 0], [0.09, 1], [0.20, 1], [0.23, 0.2], [0.26, 1], [0.38, 0]];
// Versão suave, sem piscadas, para a tela inicial.
const SOFT_FLASH: Key[] = [[0.08, 0], [0.13, 0.14], [0.42, 0]];
const SOFT_BOLT: Key[] = [[0.06, 0], [0.10, 1], [0.24, 1], [0.38, 0]];
const SHAKE_X: Key[] = [[0.09, 0], [0.12, -16], [0.17, 15], [0.22, -11], [0.28, 9], [0.36, -4], [0.46, 0]];
const SHAKE_Y: Key[] = [[0.09, 0], [0.12, 10], [0.17, -9], [0.22, -7], [0.28, 7], [0.36, 3], [0.46, 0]];
const SHAKE_ROLL: Key[] = [[0.09, 0], [0.12, -0.012], [0.17, 0.012], [0.22, 0]];
const FLY_FAR = 420 * PX;
const FLY_Y: Key[] = [[0.10, 0], [0.14, -14 * PX], [0.55, 330 * PX], [1, -520 * PX]];
const FLY_TURN: Key[] = [[0.14, 0], [0.55, 7], [1, 17.5]];
const FLY_SCALE: Key[] = [[0.10, 1], [0.14, 1], [0.55, 1.5], [1, 2.2]];
const FLY_SQUASH: Key[] = [[0.10, 1], [0.14, 0.6], [0.20, 1.1], [0.26, 1]];
const FLY_ALPHA: Key[] = [[0.55, 1], [1, 0]];
const RISE: Key[] = [[0, 0], [0.6, 1.5], [1, 1]];

const raw = (hex: string) => new Color().setStyle(hex, LinearSRGBColorSpace);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface Removal { start: number; x: number; z: number; dir: number }

export class BoardEngine {
    private readonly host: HTMLElement;
    private readonly options: EngineOptions;
    private readonly renderer: WebGLRenderer;
    private readonly canvas: HTMLCanvasElement;
    private readonly scene = new Scene();
    private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    private readonly observer: ResizeObserver;
    private readonly cleanup: (() => void)[] = [];

    private readonly tileState: InstancedBufferAttribute;
    private readonly tileExtra: InstancedBufferAttribute;
    private readonly tileTeam: InstancedBufferAttribute;
    private readonly tileFace: InstancedBufferAttribute;
    private readonly tileColor: InstancedBufferAttribute;
    private readonly towers: InstancedBufferAttribute;
    private readonly tileMaterial: ShaderMaterial;
    private readonly towerMaterial: ShaderMaterial;

    private readonly flyer: Mesh;
    private readonly flyerState: InstancedBufferAttribute;
    private readonly flyerFace: Mesh<PlaneGeometry, MeshBasicMaterial>;
    private readonly flash: Mesh<PlaneGeometry, ShaderMaterial>;
    private readonly bolt: Mesh<BufferGeometry, ShaderMaterial>[];
    private readonly boltGlow: Mesh<PlaneGeometry, ShaderMaterial>;
    private readonly waves: Mesh<RingGeometry, ShaderMaterial>[];
    private readonly shards: Mesh<InstancedBufferGeometry, ShaderMaterial>;
    private readonly landing: Mesh<RingGeometry, ShaderMaterial>;

    /** Posição de cada casa na ordem de desenho: do fundo para a frente. */
    private readonly slot = new Int32Array(CELLS);
    private readonly shown: (Team | null)[] = new Array<Team | null>(CELLS).fill(null);
    private readonly riseAt = new Float64Array(CELLS).fill(-1);
    private readonly fadeAt = new Float64Array(CELLS).fill(-1);
    private readonly winAt = new Float64Array(CELLS).fill(-1);
    private anyTower = false;
    private valid: ValidMove[] = new Array<ValidMove>(CELLS).fill(null);
    private last = -1;
    private started = false;
    private disposed = false;

    private removal: Removal | null = null;
    private landingAt = -1;
    private landingCell = 0;
    private hover = -1;
    private focus = -1;

    private vista: Vista;
    private view: number;
    private viewFrom: number;
    private viewAt = -1;
    private insets: Insets;

    private readonly right = new Vector3();
    private readonly up = new Vector3();
    private readonly toViewer = new Vector3();
    private width = 1;
    private height = 1;
    private ppu = 1;
    private zoom = 1;
    private readonly pan = new Vector2();
    private goalZoom = 1;
    private readonly goalPan = new Vector2();
    private cameraMoved = false;
    /** Metade do tabuleiro em pixels, com zoom 1. */
    private readonly half = new Vector2(1, 1);
    private director: Director | null = null;
    private shot: Shot | null = null;
    private paused = false;
    private ready = false;
    private readonly center = new Vector2();

    private readonly pointers = new Map<number, { x: number; y: number; startX: number; startY: number }>();
    private gesture = false;

    private frame = 0;
    private lastDraw = 0;
    private lastStep = 0;
    private lastFull = false;
    private slow = 0;
    private ratio: number;

    constructor(host: HTMLElement, options: EngineOptions) {
        this.host = host;
        this.options = options;
        this.vista = options.vista;
        this.insets = options.insets;
        this.view = this.viewFrom = options.vista === 'cima' ? 1 : 0;

        this.ratio = Math.min(window.devicePixelRatio || 1, options.maxRatio ?? 2);
        this.renderer = new WebGLRenderer({ alpha: true, antialias: true, depth: false, powerPreference: 'high-performance' });
        this.renderer.outputColorSpace = LinearSRGBColorSpace;
        this.renderer.setPixelRatio(this.ratio);
        this.canvas = this.renderer.domElement;
        this.canvas.setAttribute('aria-hidden', 'true');
        this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;-webkit-tap-highlight-color:transparent;' + (options.decorative ? 'pointer-events:none' : 'touch-action:none');
        host.prepend(this.canvas);

        const small = Math.min(window.screen.width, window.screen.height) < 600;
        const atlas = createAtlas(small ? 1024 : 2048, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()), () => this.invalidate());
        this.cleanup.push(() => atlas.dispose());

        // Brilho roxo no chão, embaixo do tabuleiro flutuante.
        const glow = this.fx(new CircleGeometry(1, 64), 1, '#8A3DFF', 0.75);
        glow.rotation.x = -Math.PI / 2;
        glow.position.y = -1.4;
        glow.material.uniforms.uScale.value.set(9.4, 9.4);
        glow.material.uniforms.uAlpha.value = 0.75;
        glow.visible = true;
        glow.renderOrder = 0;

        const slab = new Mesh(
            new BoxGeometry(HALF * 2, THICK, HALF * 2).translate(0, -THICK / 2, 0),
            this.material(SLAB_VERT, SLAB_FRAG, { uHalf: { value: HALF }, uThick: { value: THICK } }, FrontSide),
        );
        this.add(slab, 1);

        // Casas
        const cells = new Float32Array(CELLS * 2);
        for (let i = 0; i < CELLS; i++) {
            cells[i * 2] = (i % 10) - 4.5;
            cells[i * 2 + 1] = Math.floor(i / 10) - 4.5;
        }
        const tileGeometry = new InstancedBufferGeometry();
        const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        tileGeometry.setIndex(plane.index);
        tileGeometry.setAttribute('position', plane.attributes.position);
        tileGeometry.instanceCount = CELLS;
        const instanced = (geometry: InstancedBufferGeometry, name: string, size: number, count = CELLS, data?: Float32Array) => {
            const attribute = new InstancedBufferAttribute(data ?? new Float32Array(count * size), size);
            if (!data) attribute.setUsage(DynamicDrawUsage);
            geometry.setAttribute(name, attribute);
            return attribute;
        };
        instanced(tileGeometry, 'iCell', 2, CELLS, cells);
        this.tileFace = instanced(tileGeometry, 'iFace', 1);
        this.tileColor = instanced(tileGeometry, 'iColor', 3);
        this.tileTeam = instanced(tileGeometry, 'iTeam', 3);
        this.tileState = instanced(tileGeometry, 'iState', 4);
        this.tileExtra = instanced(tileGeometry, 'iExtra', 2);
        this.tileMaterial = this.material(TILE_VERT, TILE_FRAG, {
            uAtlas: { value: atlas }, uTime: { value: 0 },
        });
        this.add(new Mesh(tileGeometry, this.tileMaterial), 2);

        this.landing = this.fx(new RingGeometry(0.86, 1, 48), 0, '#FFFFFF');
        this.landing.rotation.x = -Math.PI / 2;
        this.landing.renderOrder = 3;

        // Torres
        const towerGeometry = this.towerInstances(small ? 28 : 40, CELLS);
        const order = Array.from({ length: CELLS }, (_, i) => i)
            .sort((a, b) => (Math.floor(a / 10) + a % 10) - (Math.floor(b / 10) + b % 10));
        const towerCells = new Float32Array(CELLS * 2);
        order.forEach((cell, slot) => {
            this.slot[cell] = slot;
            towerCells[slot * 2] = cells[cell * 2];
            towerCells[slot * 2 + 1] = cells[cell * 2 + 1];
        });
        instanced(towerGeometry, 'iCell', 2, CELLS, towerCells);
        this.towers = instanced(towerGeometry, 'iTower', 4);
        for (let i = 0; i < CELLS; i++) this.towers.setXYZW(i, -1, 0, 0, 0);
        this.towerMaterial = this.material(TOWER_VERT, TOWER_FRAG, {
            uTop: { value: 0 },
            uColor: { value: TEAM_ORDER.map(team => raw(TEAM_STYLE[team].color)) },
            uLight: { value: TEAM_ORDER.map(team => raw(TEAM_STYLE[team].light)) },
        });
        this.add(new Mesh(towerGeometry, this.towerMaterial), 4);

        // Remoção: anéis de choque, torre que voa, estilhaços, raio e clarão
        this.waves = [this.fx(new RingGeometry(0.92, 1, 64), 0, '#FFFFFF'), this.fx(new RingGeometry(0.62, 0.76, 64), 0, '#FF3D7F')];
        this.waves.forEach(wave => { wave.rotation.x = -Math.PI / 2; wave.renderOrder = 5; });

        const flyerGeometry = this.towerInstances(40, 1);
        instanced(flyerGeometry, 'iCell', 2, 1, new Float32Array(2));
        this.flyerState = instanced(flyerGeometry, 'iTower', 4, 1);
        this.flyer = new Mesh(flyerGeometry, this.towerMaterial);
        this.flyer.visible = false;
        this.add(this.flyer, 6);
        const faceTexture = this.dizzyFace();
        this.flyerFace = new Mesh(new PlaneGeometry(0.6, 0.6), new MeshBasicMaterial({ map: faceTexture, transparent: true, depthTest: false, depthWrite: false }));
        this.flyerFace.visible = false;
        this.add(this.flyerFace, 7);

        this.shards = new Mesh(this.shardGeometry(), this.material(SHARD_VERT, SHARD_FRAG, {
            uT: { value: 0 }, uOrigin: { value: new Vector3() }, uTint: { value: new Color() },
        }));
        this.shards.visible = false;
        this.add(this.shards, 8);

        this.boltGlow = this.fx(new PlaneGeometry(2, 1).translate(0, 0.5, 0), 2, '#FF6FB0');
        this.boltGlow.renderOrder = 9;
        const boltShape = this.boltGeometry();
        this.bolt = [-0.07, 0.07, 0].map((offset, i) => {
            const mesh = this.fx(i === 2 ? boltShape : boltShape.clone().translate(offset, 0, 0), 0, i === 2 ? '#FFD166' : '#FFFFFF');
            mesh.renderOrder = 10;
            return mesh;
        });

        this.flash = new Mesh(new PlaneGeometry(2, 2), this.material(FLASH_VERT, FLASH_FRAG, {
            uCenter: { value: new Vector2() }, uAspect: { value: 1 }, uAlpha: { value: 0 },
        }));
        this.flash.visible = false;
        this.add(this.flash, 11);

        this.observer = new ResizeObserver(() => this.resize());
        this.observer.observe(host);
        if (!options.decorative) this.listen();
        this.resize();
    }

    // ---------------------------------------------------------------- estado vindo do React

    update(state: SceneState) {
        const now = performance.now();
        const { reducedMotion } = this.options;
        const cells = state.board.flat();
        const gone: number[] = [];
        const added: number[] = [];

        for (let i = 0; i < CELLS; i++) {
            const cell = cells[i];
            const face = cardFace(cell?.card ?? 'Joker');
            const shape = face.kind === 'shape' ? SHAPES[face.shape] : null;
            this.tileFace.setX(i, face.kind === 'shape' ? face.shape * 12 + face.number - 1 : CORNER_FACE);
            this.setColor(this.tileColor, i, shape?.color ?? '#8B7BE8');

            const owner = cell?.owner ?? null;
            const before = this.shown[i] && this.fadeAt[i] < 0 ? this.shown[i] : null;
            if (owner !== before) {
                if (before && !owner) gone.push(i);
                if (owner) added.push(i);
            }
            if (owner) this.setColor(this.tileTeam, i, TEAM_STYLE[owner].color);
        }

        // Só é jogada de remoção se a última jogada diz isso. O resto é partida reiniciada.
        const last = state.lastMove ? state.lastMove.row * 10 + state.lastMove.col : -1;
        const struck = this.started && state.lastMove?.removed && gone.includes(last) ? last : -1;
        for (const i of gone) {
            const team = this.shown[i]!;
            if (i === struck && !reducedMotion) {
                this.shown[i] = null;
                this.startRemoval(i, team, now);
            } else if (this.started) {
                this.fadeAt[i] = now;
            } else {
                this.shown[i] = null;
            }
            if (i === struck) this.reportRemoval(i, team);
        }
        added.forEach((i, n) => {
            this.shown[i] = cells[i].owner;
            this.fadeAt[i] = -1;
            if (this.started && !reducedMotion) {
                this.riseAt[i] = now + Math.min(n * 40, 800);
                if (added.length === 1) { this.landingAt = now; this.landingCell = i; }
            }
        });

        const winners = state.winningCells
            .map(pos => pos.row * 10 + pos.col)
            .sort((a, b) => a - b);
        for (let i = 0; i < CELLS; i++) {
            const place = winners.indexOf(i);
            if (place < 0) this.winAt[i] = -1;
            else if (this.winAt[i] < 0) {
                this.winAt[i] = this.started && !reducedMotion ? now + RISE_MS + place * WIN_STEP_MS : 0;
            }
        }

        this.valid = state.valid;
        this.anyTower = !!state.anyTower;
        this.last = last;
        for (let i = 0; i < CELLS; i++) {
            this.tileState.setXYZW(
                i,
                this.valid[i] === 'place' ? 1 : 0,
                this.valid[i] === 'remove' ? 1 : 0,
                cells[i]?.owner ? 1 : 0,
                this.winAt[i] >= 0 ? 1 : 0,
            );
            this.tileExtra.setY(i, state.lastMove?.removed && i === last && !cells[i]?.owner ? 1 : 0);
        }
        for (const attribute of [this.tileFace, this.tileColor, this.tileTeam, this.tileState]) attribute.needsUpdate = true;
        this.started = true;
        this.refreshHighlight();
        this.invalidate();
    }

    setVista(vista: Vista) {
        if (vista === this.vista) return;
        this.vista = vista;
        this.resetCamera();
        this.viewFrom = this.view;
        if (this.options.reducedMotion) this.view = vista === 'cima' ? 1 : 0;
        else this.viewAt = performance.now();
        this.invalidate();
    }

    setInsets(insets: Insets) {
        this.insets = insets;
        this.invalidate();
    }

    setReducedMotion(value: boolean) {
        this.options.reducedMotion = value;
        this.invalidate();
    }

    setDirector(director: Director | null) {
        this.director = director;
        this.shot = null;
        this.invalidate();
    }

    /** Para de desenhar enquanto o componente está fora da tela. */
    setPaused(paused: boolean) {
        this.paused = paused;
        this.invalidate();
    }

    /** Volta suavemente à posição inicial. */
    resetCamera() {
        this.goalZoom = 1;
        this.goalPan.set(0, 0);
        this.cameraChanged(true);
    }

    /** Aproxima ou afasta pelo centro. */
    zoomBy(ratio: number) {
        this.zoomAt(this.center.x, this.center.y, ratio, true);
    }

    setFocus(cell: number) {
        this.focus = cell;
        this.refreshHighlight();
        this.invalidate();
    }

    dispose() {
        this.disposed = true;
        cancelAnimationFrame(this.frame);
        this.observer.disconnect();
        this.cleanup.forEach(fn => fn());
        this.scene.traverse(object => {
            if (object instanceof Mesh) {
                object.geometry.dispose();
                (object.material as Material).dispose();
            }
        });
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        this.canvas.remove();
    }

    // ---------------------------------------------------------------- montagem

    private material(vertexShader: string, fragmentShader: string, uniforms: ShaderMaterial['uniforms'], side: Side = DoubleSide) {
        // Tudo é desenhado do fundo para a frente, então não precisa de teste de profundidade.
        return new ShaderMaterial({ vertexShader, fragmentShader, uniforms, side, transparent: true, depthTest: false, depthWrite: false });
    }

    private add(mesh: Mesh, order: number) {
        mesh.renderOrder = order;
        mesh.frustumCulled = false;
        this.scene.add(mesh);
    }

    private fx<G extends BufferGeometry>(geometry: G, kind: 0 | 1 | 2, tint: string, alpha = 0) {
        const mesh = new Mesh(geometry, this.material(FX_VERT, FX_FRAG, {
            uTint: { value: raw(tint) }, uAlpha: { value: alpha }, uKind: { value: kind }, uScale: { value: new Vector2(1, 1) },
        }));
        mesh.visible = false;
        this.add(mesh, 0);
        return mesh;
    }

    private towerInstances(segments: number, count: number) {
        const source = createTowerGeometry(segments);
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(source.index);
        for (const name of ['position', 'normal', 'aPart']) geometry.setAttribute(name, source.attributes[name]);
        geometry.instanceCount = count;
        return geometry;
    }

    private shardGeometry() {
        const count = 22;
        const geometry = new InstancedBufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0.5, 0, 0.5, -0.3, 0, -0.35, -0.5, 0]), 3));
        const data = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2;
            const reach = (170 + (i * 67) % 260) * PX;
            data.set([Math.cos(angle) * reach, Math.sin(angle) * reach * 0.7, (16 + (i * 5) % 22) * PX, i * 1.7], i * 4);
        }
        geometry.setAttribute('iShard', new InstancedBufferAttribute(data, 4));
        geometry.instanceCount = count;
        return geometry;
    }

    /** O raio do protótipo, com a ponta em (0, 0) e a altura de 0 a 1. */
    private boltGeometry(): BufferGeometry {
        const points = [[150, -4], [70, 38], [112, 44], [52, 70], [98, 74], [100, 100], [132, 66], [92, 60], [150, 32], [112, 28], [184, -4]];
        return new ShapeGeometry(new Shape(points.map(([x, y]) => new Vector2((x - 100) * PX, (100 - y) / 100))));
    }

    private dizzyFace() {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.strokeStyle = ctx.fillStyle = '#160B40';
            ctx.lineWidth = 11;
            ctx.lineCap = 'round';
            for (const x of [38, 90]) {
                ctx.beginPath();
                ctx.moveTo(x - 13, 29); ctx.lineTo(x + 13, 55);
                ctx.moveTo(x + 13, 29); ctx.lineTo(x - 13, 55);
                ctx.stroke();
            }
            ctx.beginPath();
            ctx.ellipse(64, 92, 14, 17, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        const texture = new CanvasTexture(canvas);
        this.cleanup.push(() => texture.dispose());
        return texture;
    }

    private setColor(attribute: InstancedBufferAttribute, i: number, hex: string) {
        const value = parseInt(hex.slice(1), 16);
        attribute.setXYZ(i, (value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
    }

    // ---------------------------------------------------------------- toque e mouse

    private listen() {
        const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (event: HTMLElementEventMap[K]) => void) => {
            this.canvas.addEventListener(type, fn);
        };
        on('pointerdown', event => {
            if (event.button !== 0) return;
            const { x, y } = this.local(event);
            this.canvas.setPointerCapture(event.pointerId);
            if (this.pointers.size === 0) this.gesture = false;
            this.pointers.set(event.pointerId, { x, y, startX: x, startY: y });
            if (this.pointers.size > 1) this.gesture = true;
        });
        on('pointermove', event => {
            const point = this.local(event);
            const held = this.pointers.get(event.pointerId);
            if (!held) {
                if (event.pointerType === 'mouse') this.setHover(this.pick(point.x, point.y, false));
                return;
            }
            const others = [...this.pointers.entries()].filter(([id]) => id !== event.pointerId).map(([, p]) => p);
            if (others.length === 1) {
                const other = others[0];
                const before = Math.hypot(held.x - other.x, held.y - other.y);
                const after = Math.hypot(point.x - other.x, point.y - other.y);
                this.zoomAt((point.x + other.x) / 2, (point.y + other.y) / 2, before > 0 ? after / before : 1, false);
                this.moveBy((point.x - held.x) / 2, (point.y - held.y) / 2);
            } else if (others.length === 0) {
                if (Math.hypot(point.x - held.startX, point.y - held.startY) > (event.pointerType === 'mouse' ? MOUSE_SLOP : TAP_SLOP)) {
                    this.gesture = true;
                    this.setHover(-1);
                    this.canvas.style.cursor = 'grabbing';
                }
                if (this.gesture) this.moveBy(point.x - held.x, point.y - held.y);
            }
            held.x = point.x;
            held.y = point.y;
        });
        on('pointerup', event => {
            if (!this.pointers.delete(event.pointerId)) return;
            // Quem arrastou ou ampliou não está jogando.
            if (this.gesture) { this.canvas.style.cursor = ''; return; }
            const { x, y } = this.local(event);
            const cell = this.pick(x, y, event.pointerType !== 'mouse');
            if (cell >= 0) this.options.onCell?.(Math.floor(cell / 10), cell % 10);
        });
        on('pointercancel', event => { this.pointers.delete(event.pointerId); });
        on('pointerleave', () => this.setHover(-1));
        this.canvas.addEventListener('wheel', event => {
            event.preventDefault();
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
            const delta = Math.max(-240, Math.min(240, event.deltaY * unit));
            const { x, y } = this.local(event);
            // Com ctrlKey, é a pinça do touchpad, que manda valores bem menores.
            this.zoomAt(x, y, Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0018)), true);
        }, { passive: false });
        this.canvas.addEventListener('webglcontextrestored', () => this.invalidate());
    }

    private local(event: MouseEvent) {
        const box = this.canvas.getBoundingClientRect();
        return { x: event.clientX - box.left, y: event.clientY - box.top };
    }

    private setHover(cell: number) {
        if (cell === this.hover) return;
        this.hover = cell;
        this.canvas.style.cursor = cell >= 0 && (this.valid[cell] || !this.shown[cell]) ? 'pointer' : '';
        this.refreshHighlight();
        this.invalidate();
    }

    private refreshHighlight() {
        for (let i = 0; i < CELLS; i++) this.tileExtra.setX(i, i === this.hover || i === this.focus ? 1 : 0);
        this.tileExtra.needsUpdate = true;
    }

    private zoomAt(x: number, y: number, ratio: number, eased: boolean) {
        const next = Math.min(MAX_ZOOM, Math.max(1, this.goalZoom * ratio));
        const k = next / this.goalZoom;
        // O ponto sob o cursor, ou entre os dedos, fica parado.
        this.goalPan.x = x - this.center.x - (x - this.center.x - this.goalPan.x) * k;
        this.goalPan.y = y - this.center.y - (y - this.center.y - this.goalPan.y) * k;
        this.goalZoom = next;
        this.cameraChanged(eased);
    }

    private moveBy(dx: number, dy: number) {
        this.goalPan.x += dx;
        this.goalPan.y += dy;
        this.cameraChanged(false);
    }

    private cameraChanged(eased: boolean) {
        const limitX = this.half.x * (this.goalZoom - 1 + PAN_SLACK);
        const limitY = this.half.y * (this.goalZoom - 1 + PAN_SLACK);
        let x = Math.min(limitX, Math.abs(this.goalPan.x));
        let y = Math.min(limitY, Math.abs(this.goalPan.y));
        if (this.vista === '3d' && x / limitX + y / limitY > 1) {
            // Em 3D o tabuleiro é um losango na tela: o limite acompanha a borda dele,
            // para o canto da área livre nunca ficar só com o fundo.
            const along = ((limitX - x) * limitX + y * limitY) / (limitX * limitX + limitY * limitY);
            const k = Math.min(1, Math.max(0, along));
            x = limitX * (1 - k);
            y = limitY * k;
        }
        this.goalPan.set(Math.sign(this.goalPan.x) * x, Math.sign(this.goalPan.y) * y);
        if (!eased || this.options.reducedMotion) {
            this.zoom = this.goalZoom;
            this.pan.copy(this.goalPan);
        }
        const moved = this.goalZoom > 1.01 || this.goalPan.length() > 2;
        if (moved !== this.cameraMoved) {
            this.cameraMoved = moved;
            this.options.onCameraMove?.(moved);
        }
        this.invalidate();
    }

    /** Aproxima a câmera do destino. Devolve se ainda falta caminho. */
    private easeCamera(seconds: number): boolean {
        if (Math.abs(this.goalZoom - this.zoom) < 0.002 && this.goalPan.distanceTo(this.pan) < 0.3) {
            this.zoom = this.goalZoom;
            this.pan.copy(this.goalPan);
            return false;
        }
        const k = 1 - Math.exp(-seconds * 13);
        this.zoom += (this.goalZoom - this.zoom) * k;
        this.pan.lerp(this.goalPan, k);
        return true;
    }

    /** Casa sob o ponto. No toque, um erro pequeno vai para a casa válida mais próxima. */
    private pick(x: number, y: number, forgiving: boolean): number {
        // Para remover, vale tocar no corpo da torre, não só no chão dela.
        let body = -1;
        for (let i = 0; i < CELLS; i++) {
            if (this.anyTower ? !this.shown[i] : this.valid[i] !== 'remove') continue;
            const foot = this.project(i % 10 - 4.5, 0, Math.floor(i / 10) - 4.5);
            const top = this.project(i % 10 - 4.5, TOWER_HEIGHT * 0.8, Math.floor(i / 10) - 4.5);
            const inside = Math.abs(x - foot.x) < 0.34 * this.ppu && y < foot.y + 0.2 * this.ppu && y > top.y;
            if (inside && (body < 0 || this.slot[i] > this.slot[body])) body = i;
        }
        if (body >= 0) return body;

        const u = this.camera.left + x / this.ppu;
        const v = this.camera.top - y / this.ppu;
        const s = -(this.up.y * v) / this.toViewer.y;
        const px = this.right.x * u + this.up.x * v + this.toViewer.x * s + 5;
        const pz = this.right.z * u + this.up.z * v + this.toViewer.z * s + 5;
        const inside = px >= 0 && px < 10 && pz >= 0 && pz < 10;
        const cell = inside ? Math.floor(pz) * 10 + Math.floor(px) : -1;
        if (!forgiving || (cell >= 0 && this.valid[cell])) return cell;

        let best = cell;
        let distance = 0.8;
        for (let i = 0; i < CELLS; i++) {
            if (!this.valid[i]) continue;
            const d = Math.hypot(px - (i % 10 + 0.5), pz - (Math.floor(i / 10) + 0.5));
            if (d < distance) { distance = d; best = i; }
        }
        return best;
    }

    private project(x: number, y: number, z: number) {
        const u = x * this.right.x + y * this.right.y + z * this.right.z;
        const v = x * this.up.x + y * this.up.y + z * this.up.z;
        return { x: (u - this.camera.left) * this.ppu, y: (this.camera.top - v) * this.ppu };
    }

    // ---------------------------------------------------------------- câmera

    private resize() {
        this.width = Math.max(1, this.host.clientWidth);
        this.height = Math.max(1, this.host.clientHeight);
        this.renderer.setSize(this.width, this.height, false);
        this.placeCamera(0, 0, 0);
        this.cameraChanged(false);
        // Desenha já, para o quadro não piscar vazio ao mudar de tamanho.
        this.draw(performance.now());
    }

    private aim(tilt: number, turn: number) {
        const cosTilt = Math.cos(tilt), sinTilt = Math.sin(tilt), cosTurn = Math.cos(turn), sinTurn = Math.sin(turn);
        this.toViewer.set(sinTurn * cosTilt, sinTilt, cosTurn * cosTilt);
        this.right.set(cosTurn, 0, -sinTurn);
        this.up.set(-sinTurn * sinTilt, cosTilt, -cosTurn * sinTilt);
    }

    private placeCamera(shakeX: number, shakeY: number, roll: number) {
        let tilt = TILT_3D + (Math.PI / 2 - TILT_3D) * this.view;
        let turn = (Math.PI / 4) * (1 - this.view);
        this.aim(tilt, turn);
        const cosTilt = Math.cos(tilt), sinTilt = Math.sin(tilt);

        const halfW = HALF * (Math.abs(this.right.x) + Math.abs(this.right.z));
        const halfV = HALF * (Math.abs(this.up.x) + Math.abs(this.up.z));
        const low = -halfV - THICK * cosTilt;
        const high = Math.max(halfV, halfV - 0.69 * 2 * sinTilt * (1 - this.view) + TOWER_HEIGHT * cosTilt);

        const { top = 0, right = 0, bottom = 0, left = 0 } = this.insets;
        const freeW = Math.max(40, this.width - left - right);
        const freeH = Math.max(40, this.height - top - bottom);
        this.center.set(left + freeW / 2, top + freeH / 2);
        const fit = Math.min(freeW / (halfW * 2), freeH / (high - low));
        this.half.set(halfW * fit, (high - low) / 2 * fit);
        this.ppu = fit * this.zoom;
        let focusX = 0;
        let focusY = (high + low) / 2;
        const shot = this.shot;
        if (shot) {
            tilt = shot.tilt * Math.PI / 180;
            turn = shot.turn * Math.PI / 180;
            this.aim(tilt, turn);
            this.ppu = fit * shot.zoom;
            focusX = shot.x * this.right.x + shot.z * this.right.z;
            focusY += shot.x * this.up.x + shot.z * this.up.z;
        }

        const k = this.ppu * PX;
        const sx = this.center.x + this.pan.x + shakeX * k;
        const sy = this.center.y + this.pan.y + shakeY * k;
        const camera = this.camera;
        camera.left = focusX - sx / this.ppu;
        camera.right = camera.left + this.width / this.ppu;
        camera.top = focusY + sy / this.ppu;
        camera.bottom = camera.top - this.height / this.ppu;
        camera.updateProjectionMatrix();
        camera.position.copy(this.toViewer).multiplyScalar(60);
        camera.matrixAutoUpdate = true;
        camera.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), turn)
            .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -tilt));
        if (roll) camera.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll));
    }

    // ---------------------------------------------------------------- animações

    private startRemoval(cell: number, team: Team, now: number) {
        const x = cell % 10 - 4.5;
        const z = Math.floor(cell / 10) - 4.5;
        this.removal = { start: now, x, z, dir: x - z < -1 ? -1 : 1 };
        this.flyerState.setXYZW(0, TEAM_ORDER.indexOf(team), 1, 0, 1);
        this.shards.material.uniforms.uTint.value.copy(raw(TEAM_STYLE[team].color));
        this.shards.material.uniforms.uOrigin.value.set(x, 0.3, z);
    }

    private reportRemoval(cell: number, team: Team) {
        const row = Math.floor(cell / 10), col = cell % 10;
        const { x, y } = this.project(col - 4.5, 0, row - 4.5);
        this.options.onRemoval?.({ row, col, team, x, y });
    }

    private animateRemoval(now: number) {
        const active = this.removal;
        const t = active ? (now - active.start) / REMOVAL_MS : 1;
        const running = !!active && t < 1;
        if (!running) this.removal = null;

        const soft = this.options.decorative;
        const flashAlpha = running ? track(t, soft ? SOFT_FLASH : FLASH) : 0;
        const boltAlpha = running ? track(t, soft ? SOFT_BOLT : BOLT) : 0;
        this.flash.visible = flashAlpha > 0.002;
        this.boltGlow.visible = boltAlpha > 0.002;
        this.bolt.forEach(mesh => { mesh.visible = boltAlpha > 0.002; });
        this.flyer.visible = running;
        this.flyerFace.visible = running && t > 0.1;
        this.shards.visible = running && t > 0.1;
        this.waves.forEach(wave => { wave.visible = running && t > 0.1 && t < 0.45; });
        if (!active || !running) return;

        const foot = this.project(active.x, 0, active.z);
        this.flash.material.uniforms.uAlpha.value = flashAlpha;
        this.flash.material.uniforms.uAspect.value = this.width / this.height;
        this.flash.material.uniforms.uCenter.value.set(foot.x / this.width * 2 - 1, 1 - foot.y / this.height * 2);

        const reach = foot.y / this.ppu + 0.5;
        const size = Math.max(1, reach / 9);
        this.bolt.forEach(mesh => {
            mesh.position.set(active.x, 0, active.z);
            mesh.quaternion.copy(this.camera.quaternion);
            mesh.material.uniforms.uScale.value.set(size, reach);
            mesh.material.uniforms.uAlpha.value = boltAlpha;
        });
        this.boltGlow.position.set(active.x, 0, active.z);
        this.boltGlow.quaternion.copy(this.camera.quaternion);
        this.boltGlow.material.uniforms.uScale.value.set(1.5, reach);
        this.boltGlow.material.uniforms.uAlpha.value = boltAlpha * 0.6;

        const wave = clamp01((t - 0.1) / 0.35);
        this.waves.forEach(mesh => {
            const radius = 0.3 + 4 * easeOut(wave);
            mesh.position.set(active.x, 0.02, active.z);
            mesh.material.uniforms.uScale.value.set(radius, radius);
            mesh.material.uniforms.uAlpha.value = 1 - wave;
        });
        this.shards.material.uniforms.uT.value = t;

        const spin = new Quaternion().setFromAxisAngle(this.toViewer, -track(t, FLY_TURN) * active.dir);
        const scale = track(t, FLY_SCALE);
        const squash = track(t, FLY_SQUASH);
        this.flyer.position.set(active.x, 0, active.z)
            .addScaledVector(this.right, clamp01((t - 0.14) / 0.86) * FLY_FAR * active.dir)
            .addScaledVector(this.up, track(t, FLY_Y));
        this.flyer.quaternion.copy(spin);
        this.flyer.scale.set(scale * (2 - squash), scale * squash, scale * (2 - squash));
        this.flyerState.setW(0, track(t, FLY_ALPHA));
        this.flyerState.needsUpdate = true;
        this.flyerFace.position.set(0, 0.42 * scale * squash, 0).applyQuaternion(spin).add(this.flyer.position);
        this.flyerFace.quaternion.copy(spin).multiply(this.camera.quaternion);
        this.flyerFace.scale.setScalar(scale);
        this.flyerFace.material.opacity = track(t, FLY_ALPHA);
    }

    private animateTowers(now: number): boolean {
        let busy = false;
        for (let i = 0; i < CELLS; i++) {
            const slot = this.slot[i];
            const team = this.shown[i];
            if (!team) { this.towers.setXYZW(slot, -1, 0, 0, 0); continue; }
            let height = 1;
            let alpha = 1;
            if (this.riseAt[i] >= 0) {
                const t = (now - this.riseAt[i]) / RISE_MS;
                height = track(clamp01(t), RISE);
                if (t >= 1) this.riseAt[i] = -1; else busy = true;
            }
            if (this.fadeAt[i] >= 0) {
                alpha = 1 - (now - this.fadeAt[i]) / FADE_MS;
                if (alpha <= 0) { this.shown[i] = null; this.fadeAt[i] = -1; alpha = 0; } else busy = true;
            }
            if (this.winAt[i] >= 0) {
                const t = now - this.winAt[i];
                height *= 1 + (WIN_HEIGHT - 1) * easeOut(clamp01(t / WIN_GROW_MS));
                if (!this.options.reducedMotion) {
                    if (t > WIN_GROW_MS) height *= 1 + 0.09 * Math.sin((now / 1000) * 4 - (i % 10 + Math.floor(i / 10)) * 0.8) * clamp01((t - WIN_GROW_MS) / 600);
                    busy = true;
                }
            }
            this.towers.setXYZW(slot, TEAM_ORDER.indexOf(team), height, i === this.last ? 1 : 0, alpha);
        }
        this.towers.needsUpdate = true;

        const t = this.landingAt < 0 ? 1 : (now - this.landingAt) / 700;
        this.landing.visible = t < 1;
        if (t < 1) {
            const radius = 0.35 + 1.1 * easeOut(clamp01(t));
            this.landing.position.set(this.landingCell % 10 - 4.5, 0.01, Math.floor(this.landingCell / 10) - 4.5);
            this.landing.material.uniforms.uScale.value.set(radius, radius);
            this.landing.material.uniforms.uAlpha.value = 0.8 * (1 - t);
            busy = true;
        } else this.landingAt = -1;
        return busy;
    }

    // ---------------------------------------------------------------- desenho: só quando algo muda

    private invalidate() {
        if (!this.frame && !this.disposed && !this.paused) this.frame = requestAnimationFrame(this.tick);
    }

    private readonly tick = (now: number) => {
        this.frame = 0;
        if (this.disposed || this.paused) return;
        const maxFps = this.options.maxFps;
        if (maxFps && now - this.lastDraw < 1000 / maxFps - 4) { this.invalidate(); return; }
        const pulsing = !this.options.reducedMotion && this.valid.some(Boolean);
        const moving = this.viewAt >= 0 || !!this.removal || this.landingAt >= 0;
        // Só o pulso das casas: 30 quadros por segundo bastam e poupam a bateria.
        const calm = pulsing && !moving && !this.lastFull;
        if (calm && now - this.lastDraw < 30) { this.invalidate(); return; }
        const busy = this.draw(now);
        if (this.lastFull && busy) this.adapt(now - this.lastDraw);
        this.lastFull = busy;
        this.lastDraw = now;
        if (!this.ready) { this.ready = true; this.options.onReady?.(); }
        if (busy || pulsing) this.invalidate();
    };

    /** Se o aparelho não acompanha, baixa a resolução em passos. */
    private adapt(ms: number) {
        if (ms > 200) return;
        this.slow = ms > Math.max(26, 1400 / (this.options.maxFps ?? 60)) ? this.slow + 1 : Math.max(0, this.slow - 1);
        if (this.slow > 24 && this.ratio > 1) {
            this.slow = 0;
            this.ratio = Math.max(1, this.ratio - 0.5);
            this.renderer.setPixelRatio(this.ratio);
            this.renderer.setSize(this.width, this.height, false);
        }
    }

    private draw(now: number): boolean {
        const begin = performance.now();
        // Depois de uma pausa, a cena continua de onde parou.
        const seconds = Math.min(0.05, Math.max(0, (now - this.lastStep) / 1000));
        this.lastStep = now;
        let busy = this.easeCamera(seconds);
        if (this.director) { this.shot = this.director.frame(seconds); busy = true; }
        if (this.viewAt >= 0) {
            const t = clamp01((now - this.viewAt) / VIEW_MS);
            const goal = this.vista === 'cima' ? 1 : 0;
            this.view = this.viewFrom + (goal - this.viewFrom) * easeOut(t);
            if (t >= 1) this.viewAt = -1; else busy = true;
        }
        const t = this.removal ? (now - this.removal.start) / REMOVAL_MS : 1;
        // Na tela inicial a câmera é um movimento só, sem tranco.
        const force = this.options.decorative ? 0 : 1;
        this.placeCamera(track(t, SHAKE_X) * force, track(t, SHAKE_Y) * force, track(t, SHAKE_ROLL) * force);
        this.animateRemoval(now);
        busy = this.animateTowers(now) || busy || !!this.removal;

        const tiles = this.tileMaterial.uniforms;
        tiles.uTime.value = this.options.reducedMotion ? 0 : (now / 1000) % 1300;
        this.towerMaterial.uniforms.uTop.value = clamp01((this.view - 0.5) * 2);
        this.renderer.render(this.scene, this.camera);
        this.options.onFrame?.(performance.now() - begin, this.renderer.info.render.calls);
        return busy;
    }
}
