import type { Team } from '../../types/game.types';

/** Cores e formas do layout aprovado. Os códigos das cartas não mudam: aqui é só exibição. */

export type ShapeId = 0 | 1 | 2 | 3;

export interface ShapeStyle {
    name: string;
    color: string;
    floor: string;
    /** Contorno no quadro de -50 a 50, com o y para baixo (igual ao SVG do protótipo). */
    path: string;
}

export const SHAPES: readonly ShapeStyle[] = [
    { name: 'Círculo', color: '#5B74FF', floor: '#1A1C66', path: 'M-36 0A36 36 0 1 1 36 0A36 36 0 1 1 -36 0Z' },
    { name: 'Quadrado', color: '#FF3DA6', floor: '#45125C', path: 'M0 -46L46 0L0 46L-46 0Z' },
    { name: 'Triângulo', color: '#FF9130', floor: '#46243F', path: 'M0 -50L46 32L-46 32Z' },
    { name: 'Hexágono', color: '#00E5FF', floor: '#0E3563', path: 'M-21 -37L21 -37L43 0L21 37L-21 37L-43 0Z' },
];

export const CORNER_PATH = 'M0 -26L26 0L0 26L-26 0Z';

export const TEAM_ORDER: readonly Team[] = ['red', 'blue', 'green'];

export const TEAM_STYLE: Record<Team, { color: string; light: string }> = {
    red: { color: '#FF4FC0', light: '#FFD27A' },
    blue: { color: '#3F9BFF', light: '#D3ECFF' },
    green: { color: '#A6F02E', light: '#F3FFC9' },
};

const SUIT_ORDER = '♣♦♥♠';
const RANK_ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Q', 'K', 'A'];

export type CardFace =
    | { kind: 'shape'; shape: ShapeId; number: number; label: string }
    | { kind: 'corner'; label: string }
    | { kind: 'plus'; label: string }
    | { kind: 'minus'; label: string };

/** Traduz o código interno ("6♣", "J♠", "Joker") para o que aparece na tela. */
export function cardFace(code: string): CardFace {
    if (code === 'Joker') return { kind: 'corner', label: 'Canto, aceita qualquer peça' };
    const suit = code.slice(-1);
    const rank = code.slice(0, -1);
    if (rank === 'J') {
        return suit === '♣' || suit === '♦'
            ? { kind: 'plus', label: 'Mais, coloca em qualquer casa livre' }
            : { kind: 'minus', label: 'Menos, remove uma torre' };
    }
    const shape = Math.max(0, SUIT_ORDER.indexOf(suit)) as ShapeId;
    const number = RANK_ORDER.indexOf(rank) + 1;
    return { kind: 'shape', shape, number, label: `${SHAPES[shape].name} ${number}` };
}

/** Durações em milissegundos, para a interface acompanhar as animações. */
export const RISE_MS = 600;
export const REMOVAL_MS = 3000;
export const VIEW_MS = 700;
