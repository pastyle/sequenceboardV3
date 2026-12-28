import type { Team } from '../types/game.types';

const circle = (r: number) => `M${-r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 ${-r} 0Z`;

/** Desenho de uma torre de luz com a base no ponto (0, 0). */
export function towerPaths(team: Team, size: number, height: number, flat = false) {
    if (flat) {
        return {
            body: circle(20), ring: circle(20), core: circle(9),
            detail: { red: '', blue: circle(14), green: 'M0 -20V-14M0 14V20M-20 0H-14M14 0H20' }[team],
        };
    }
    const a = size * 0.86;
    const b = size * 0.48;
    const ellipse = (y: number, k: number) =>
        `M${-a * k} ${y}A${a * k} ${b * k} 0 1 1 ${a * k} ${y}A${a * k} ${b * k} 0 1 1 ${-a * k} ${y}Z`;
    return {
        body: `M${-a} 0A${a} ${b} 0 0 0 ${a} 0V${-height}H${-a}Z`,
        ring: ellipse(0, 1.14),
        core: ellipse(0, 0.55),
        detail: { red: '', blue: ellipse(-height * 0.26, 1) + ellipse(-height * 0.5, 1), green: `M0 0V${-height * 0.85}` }[team],
    };
}
