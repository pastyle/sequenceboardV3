import { BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry, RingGeometry, PlaneGeometry } from 'three';

/** Raio da torre, em casas. */
export const TOWER_RADIUS = 0.316;

const FLOOR = 0.012;

function flat(geometry: BufferGeometry, y: number) {
    return geometry.rotateX(-Math.PI / 2).translate(0, y, 0);
}

/**
 * Todas as partes dos três tipos de torre numa geometria só. O shader esconde as que não são
 * do time, então o tabuleiro cheio continua sendo um único desenho para a placa de vídeo.
 * A altura vai de 0 a 1; o shader multiplica pela altura real.
 */
export function createTowerGeometry(segments: number): BufferGeometry {
    const R = TOWER_RADIUS;
    const parts: [number, BufferGeometry][] = [
        [0, flat(new CircleGeometry(0.82, 24), FLOOR)],
        [6, flat(new CircleGeometry(0.324, segments), FLOOR)],
        [2, flat(new RingGeometry(0.342, 0.378, segments), FLOOR)],
        [3, flat(new CircleGeometry(0.174, 24), FLOOR)],
        [7, flat(new RingGeometry(0.212, 0.244, segments), FLOOR)],
        ...[0, 1, 2, 3].map((k): [number, BufferGeometry] => [
            8,
            flat(new PlaneGeometry(0.034, 0.12).translate(0, 0.275, 0).rotateZ(k * Math.PI / 2), FLOOR),
        ]),
        [5, new CylinderGeometry(0.03, 0.05, 0.85, 8, 1, true).translate(0, 0.425, 0)],
        [1, new CylinderGeometry(R, R, 1, segments, 5, true).translate(0, 0.5, 0)],
        [4, new CylinderGeometry(R * 1.03, R * 1.03, 0.045, segments, 1, true).translate(0, 0.27, 0)],
        [4, new CylinderGeometry(R * 1.03, R * 1.03, 0.045, segments, 1, true).translate(0, 0.52, 0)],
    ];

    const position: number[] = [];
    const normal: number[] = [];
    const part: number[] = [];
    const index: number[] = [];
    for (const [id, geometry] of parts) {
        const base = position.length / 3;
        position.push(...geometry.attributes.position.array);
        normal.push(...geometry.attributes.normal.array);
        for (let i = 0; i < geometry.attributes.position.count; i++) part.push(id);
        for (const v of geometry.index!.array) index.push(base + v);
        geometry.dispose();
    }

    const merged = new BufferGeometry();
    merged.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    merged.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
    merged.setAttribute('aPart', new BufferAttribute(new Float32Array(part), 1));
    merged.setIndex(index);
    return merged;
}
