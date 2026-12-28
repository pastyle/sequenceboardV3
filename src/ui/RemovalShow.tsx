import React from 'react';

/** Clarão, faixa com a provocação e a peça "−" rindo. O raio e a torre voando ficam no tabuleiro. */
export const RemovalShow: React.FC<{ phrase: string; sub: string }> = ({ phrase, sub }) => (
    <div className="golpe" role="status">
        <div className="golpe-clarao" />
        <div className="golpe-faixa">
            <div className="golpe-frase">{phrase}</div>
            <div className="golpe-sub">{sub}</div>
        </div>
        <svg className="golpe-riso" aria-hidden="true" viewBox="0 0 100 100">
            <rect x="6" y="6" width="88" height="88" rx="10" fill="#7A5BFF" stroke="#FFFFFF" strokeWidth="5" />
            <path d="M22 34L42 40" stroke="#160B40" strokeWidth="6" strokeLinecap="round" />
            <circle cx="33" cy="46" r="6" fill="#160B40" />
            <path d="M60 45Q68 36 77 45" fill="none" stroke="#160B40" strokeWidth="6" strokeLinecap="round" />
            <path d="M26 64Q52 76 78 58Q74 84 50 82Q32 81 26 64Z" fill="#160B40" />
            <path d="M42 76Q50 66 62 74Q58 82 50 82Q45 81 42 76Z" fill="#FF5C8A" />
        </svg>
    </div>
);
