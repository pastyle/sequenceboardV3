import React from 'react';
import type { Shape } from './pieces';

// Desenho das peças vistas de frente, em uma área de 100 x 100. No tabuleiro, o plano inclinado dá a perspectiva.
const FACE: Record<Shape['name'], { path: string; y: number; size: number }> = {
    shape_circle: { path: 'M-40 0A40 40 0 1 1 40 0A40 40 0 1 1 -40 0Z', y: 0, size: 47 },
    shape_square: { path: 'M-38 -38H38V38H-38Z', y: 0, size: 48 },
    shape_shield: { path: 'M-32 -38H32L41 -29V15L0 43L-41 15V-29Z', y: -3, size: 47 },
    shape_hexagon: { path: 'M-22 -38H22L44 0L22 38H-22L-44 0Z', y: 0, size: 47 },
};

interface PieceFaceProps {
    shape: Shape;
    number: number;
    color?: string;
    hideNumber?: boolean;
}

export const PieceFace: React.FC<PieceFaceProps> = ({ shape, number, color = shape.color, hideNumber }) => {
    const { path, y, size } = FACE[shape.name];
    const glow = `brilho-${color.slice(1)}`;
    return (
        <>
            <radialGradient id={glow}>
                <stop offset="0" stopColor={color} stopOpacity="0.5" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
            </radialGradient>
            <circle cy={y} r="36" fill={`url(#${glow})`} />
            <path d={path} fill="none" stroke={color} strokeWidth="5.5" strokeLinejoin="miter" />
            {!hideNumber && (
                <text
                    x="-1" y={y + size * 0.35} textAnchor="middle" fill={color} fontFamily="Poppins, 'Exo 2', sans-serif"
                    fontStyle="italic" fontWeight="900" fontSize={size}
                >
                    {number}
                </text>
            )}
        </>
    );
};
