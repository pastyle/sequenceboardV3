import type { Team } from '../../types/game.types';

/** Cores e formas do layout aprovado. Os códigos das cartas não mudam: aqui é só exibição. */

export type ShapeId = 0 | 1 | 2 | 3;

export interface ShapeStyle {
    name: string;
    color: string;
    /** Contorno no quadro de -50 a 50, com o y para baixo, alinhado com as bordas da casa. */
    path: string;
    /** Tamanho do número e altura do centro dele dentro da forma. */
    numberSize: number;
    centerY: number;
}

/** Azul bem escuro do chão de todas as casas. */
export const TILE_FLOOR = '#17124F';
/** Espessura do contorno das formas. */
export const STROKE = 5.5;
export const NUMBER_FAMILY = "'Poppins', 'Trebuchet MS', sans-serif";

/** Mesmas medidas de ui/PieceFace.tsx, que desenha as peças da mão. Mude os dois juntos. */
export const SHAPES: readonly ShapeStyle[] = [
    { name: 'Círculo', color: '#5B74FF', path: 'M-40 0A40 40 0 1 1 40 0A40 40 0 1 1 -40 0Z', numberSize: 47, centerY: 0 },
    { name: 'Quadrado', color: '#FF3DA6', path: 'M-38 -38H38V38H-38Z', numberSize: 48, centerY: 0 },
    { name: 'Escudo', color: '#FF9130', path: 'M-32 -38H32L41 -29V15L0 43L-41 15V-29Z', numberSize: 47, centerY: -3 },
    { name: 'Hexágono', color: '#00E5FF', path: 'M-22 -38H22L44 0L22 38H-22L-44 0Z', numberSize: 47, centerY: 0 },
];

export const CORNER_PATH = 'M-20 -20H20V20H-20Z';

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
