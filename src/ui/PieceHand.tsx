import React from 'react';
import { useLanguage } from '../i18n';
import { pieceInfo, pieceName } from './pieces';

interface PieceHandProps {
    hand: string[];
    selectedIndex: number;
    dimmed: boolean;
    onPick: (index: number) => void;
    onHover: (card: string | null) => void;
}

export const PieceHand: React.FC<PieceHandProps> = ({ hand, selectedIndex, dimmed, onPick, onHover }) => {
    const { t } = useLanguage();
    return (
        <div className="pecas" style={{ opacity: dimmed ? 0.5 : 1 }}>
            {hand.map((card, i) => {
                const info = pieceInfo(card);
                const on = i === selectedIndex;
                const special = info.kind !== 'shape';
                const color = special ? '#FFFFFF' : info.shape.color;
                const path = special ? (info.kind === 'plus' ? 'M-26 0H26M0 -26V26' : 'M-26 0H26') : info.shape.path;
                return (
                    <button
                        key={`${card}-${i}`}
                        type="button"
                        className="peca"
                        aria-pressed={on}
                        aria-label={pieceName(card, t)}
                        onClick={() => onPick(i)}
                        // Só o mouse mostra a prévia; no toque ela ficaria presa na tela.
                        onPointerEnter={e => { if (e.pointerType === 'mouse') onHover(card); }}
                        onPointerLeave={() => onHover(null)}
                        style={{
                            marginBottom: on ? 9 : 0,
                            border: on ? '3px solid #FFFFFF' : `1px solid ${special ? 'rgba(255,255,255,0.6)' : `${color}88`}`,
                            boxShadow: on ? `0 0 26px ${color}` : 'inset 0 0 0 3px rgba(255,255,255,0.06), 0 5px 0 #05021C',
                            background: special ? 'linear-gradient(135deg, #8B7BE8, #5B35B8)' : `linear-gradient(135deg, ${info.shape.floor}, #150C40 90%)`,
                        }}
                    >
                        <svg aria-hidden="true" viewBox="-54 -54 108 108">
                            <path d={path} fill={special ? 'none' : color} fillOpacity={0.12} stroke={color} strokeWidth={special ? 10 : 3.4} strokeLinecap="round" strokeLinejoin="round" />
                            {!special && (
                                <text x="0" y={info.shape.name === 'shape_triangle' ? 20 : 13} textAnchor="middle" fontFamily="'Exo 2', sans-serif" fontSize="38" fontWeight="600" fill="#FFFFFF">{info.number}</text>
                            )}
                        </svg>
                    </button>
                );
            })}
        </div>
    );
};
