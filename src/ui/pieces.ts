import type { Team } from '../types/game.types';

// Tradução só de exibição: os códigos internos das cartas ("6♣", "J♠") não mudam.

export type ShapeKey = 'shape_circle' | 'shape_square' | 'shape_shield' | 'shape_hexagon';

export interface Shape {
    name: ShapeKey;
    path: string;
    color: string;
    floor: string;
}

const SHAPES: Record<string, Shape> = {
    '♣': { name: 'shape_circle', path: 'M-36 0A36 36 0 1 1 36 0A36 36 0 1 1 -36 0Z', color: '#5B74FF', floor: '#1A1C66' },
    '♦': { name: 'shape_square', path: 'M0 -46L46 0L0 46L-46 0Z', color: '#FF3DA6', floor: '#45125C' },
    '♥': { name: 'shape_shield', path: 'M-32 -38H32L41 -29V15L0 43L-41 15V-29Z', color: '#FF9130', floor: '#46243F' },
    '♠': { name: 'shape_hexagon', path: 'M-21 -37L21 -37L43 0L21 37L-21 37L-43 0Z', color: '#00E5FF', floor: '#0E3563' },
};

export const SHAPE_LIST = Object.values(SHAPES);

const RANK_ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Q', 'K', 'A'];

export type PieceInfo =
    | { kind: 'corner' }
    | { kind: 'plus' }
    | { kind: 'minus' }
    | { kind: 'shape'; shape: Shape; number: number };

export function pieceInfo(card: string): PieceInfo {
    if (card === 'Joker') return { kind: 'corner' };
    const suit = card.slice(-1);
    if (card.startsWith('J')) return { kind: suit === '♣' || suit === '♦' ? 'plus' : 'minus' };
    return { kind: 'shape', shape: SHAPES[suit], number: RANK_ORDER.indexOf(card.slice(0, -1)) + 1 };
}

export function pieceName(card: string, t: Record<string, string>): string {
    const info = pieceInfo(card);
    if (info.kind === 'shape') return `${t[info.shape.name]} ${info.number}`;
    return t[`piece_${info.kind}`];
}

export interface TeamLook {
    main: string;
    light: string;
    rgb: string;
    gradient: string;
    panel: string;
}

export const TEAM_LOOK: Record<Team, TeamLook> = {
    red: { main: '#FF4FC0', light: '#FFD27A', rgb: '255,79,192', gradient: 'linear-gradient(120deg, #FF4FC0, #FFD166)', panel: 'linear-gradient(100deg, #6A1670, #2A1260)' },
    blue: { main: '#3F9BFF', light: '#D3ECFF', rgb: '63,155,255', gradient: 'linear-gradient(120deg, #2F6BFF, #3F9BFF)', panel: 'linear-gradient(100deg, #1B3FA8, #16145C)' },
    green: { main: '#A6F02E', light: '#F3FFC9', rgb: '166,240,46', gradient: 'linear-gradient(120deg, #5FBF2E, #A6F02E)', panel: 'linear-gradient(100deg, #3E6A1A, #16145C)' },
};

export const TEAM_BY_NUMBER: Record<number, Team> = { 1: 'red', 2: 'blue', 3: 'green' };
