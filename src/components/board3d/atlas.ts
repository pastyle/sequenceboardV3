import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { CORNER_PATH, SHAPES } from './theme';

/**
 * Uma única imagem com as 49 faces do tabuleiro. Cada canal guarda uma máscara:
 * vermelho = forma, verde = número, azul = brilho em volta da forma. O shader aplica as cores.
 */
export const ATLAS_GRID = 8;
/** Tamanho do quadro de cada face, nas unidades do desenho (-60 a 60). */
export const ATLAS_SPAN = 120;
/** Linha de base do número dentro do quadro. */
export const ATLAS_BASELINE = 15;
export const CORNER_FACE = 48;

const NUMBER_FONT = "600 42px 'Exo 2', 'Trebuchet MS', sans-serif";

function draw(canvas: HTMLCanvasElement, size: number) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cell = size / ATLAS_GRID;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.font = NUMBER_FONT;

    for (let i = 0; i <= CORNER_FACE; i++) {
        const corner = i === CORNER_FACE;
        const shape = Math.floor(i / 12);
        const path = new Path2D(corner ? CORNER_PATH : SHAPES[shape].path);
        const scale = cell / ATLAS_SPAN;
        ctx.save();
        ctx.beginPath();
        ctx.rect((i % ATLAS_GRID) * cell, Math.floor(i / ATLAS_GRID) * cell, cell, cell);
        ctx.clip();
        ctx.translate(((i % ATLAS_GRID) + 0.5) * cell, (Math.floor(i / ATLAS_GRID) + 0.5) * cell);
        ctx.scale(scale, scale);

        ctx.lineWidth = corner ? 5 : 3.6;
        ctx.fillStyle = 'rgba(255,0,0,0.14)';
        ctx.fill(path);
        ctx.strokeStyle = '#f00';
        ctx.stroke(path);

        // shadowBlur em vez de filter: o Safari não tem ctx.filter.
        ctx.shadowColor = '#00f';
        ctx.shadowBlur = 9 * scale;
        ctx.strokeStyle = '#00f';
        ctx.lineWidth = 2;
        ctx.stroke(path);
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';

        if (!corner) {
            ctx.fillStyle = '#0f0';
            ctx.fillText(String((i % 12) + 1), 0, ATLAS_BASELINE + (shape === 2 ? 6 : 0));
        }
        ctx.restore();
    }
}

export function createAtlas(size: number, anisotropy: number, onReady: () => void) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas, size);

    const texture = new CanvasTexture(canvas);
    texture.flipY = false;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = anisotropy;

    let alive = true;
    texture.addEventListener('dispose', () => { alive = false; });
    // A Exo 2 pode chegar depois: redesenha os números quando ela carregar.
    document.fonts?.load(NUMBER_FONT, '0123456789').then(faces => {
        if (!alive || faces.length === 0) return;
        draw(canvas, size);
        texture.needsUpdate = true;
        onReady();
    }).catch(() => { /* segue com a fonte reserva */ });

    return texture;
}
