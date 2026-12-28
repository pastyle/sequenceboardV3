import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { CORNER_PATH, NUMBER_FAMILY, SHAPES, STROKE } from './theme';

/**
 * Uma única imagem com as 49 faces do tabuleiro. Cada canal guarda uma máscara:
 * vermelho = forma, verde = número, azul = brilho atrás do número. O shader aplica as cores.
 */
export const ATLAS_GRID = 8;
/** Tamanho do quadro de cada face, nas unidades do desenho (-60 a 60). */
export const ATLAS_SPAN = 120;
export const CORNER_FACE = 48;

function draw(canvas: HTMLCanvasElement, size: number) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cell = size / ATLAS_GRID;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'miter';
    ctx.textAlign = 'center';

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

        ctx.lineWidth = STROKE;
        ctx.strokeStyle = '#f00';
        ctx.stroke(path);

        if (!corner) {
            const { numberSize, centerY } = SHAPES[shape];
            const glow = ctx.createRadialGradient(0, centerY, 0, 0, centerY, 36);
            glow.addColorStop(0, '#00f');
            glow.addColorStop(1, '#000');
            ctx.fillStyle = glow;
            ctx.fillRect(-36, centerY - 36, 72, 72);
            ctx.font = `italic 900 ${numberSize}px ${NUMBER_FAMILY}`;
            ctx.fillStyle = '#0f0';
            ctx.fillText(String((i % 12) + 1), -1, centerY + numberSize * 0.35);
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
    // A Poppins pode chegar depois: redesenha os números quando ela carregar.
    document.fonts?.load(`italic 900 54px ${NUMBER_FAMILY}`, '0123456789').then(faces => {
        if (!alive || faces.length === 0) return;
        draw(canvas, size);
        texture.needsUpdate = true;
        onReady();
    }).catch(() => { /* segue com a fonte reserva */ });

    return texture;
}
