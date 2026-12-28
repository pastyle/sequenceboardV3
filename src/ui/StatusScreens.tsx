import React from 'react';
import { useLanguage } from '../i18n';
import { Scene, TopBar } from './Scene';
import { Slab, Tower } from './Tower';

export const LoadingScreen: React.FC = () => {
    const { t } = useLanguage();
    return (
        <Scene>
            <TopBar />
            <div className="recado" role="status">
                <svg aria-hidden="true" viewBox="480 260 480 330" style={{ width: 'min(480px, 86vw)' }}>
                    <Slab cx={720} cy={430} hw={220} hh={122} depth={26} />
                    <g transform="translate(720 370)"><Tower team="green" size={44} height={101} stroke={4} /></g>
                    <g transform="translate(620 430)"><Tower team="red" size={44} height={101} stroke={4} /></g>
                    <g transform="translate(820 430)"><Tower team="blue" size={44} height={101} stroke={4} /></g>
                </svg>
                <h1 className="tt">{t.loading_title}</h1>
                <p style={{ fontSize: 19 }}>{t.loading_text}</p>
                <div className="pn" style={{ width: 'min(420px, 80vw)', height: 30 }}>
                    <div style={{ position: 'absolute', inset: 6, overflow: 'hidden' }}>
                        <div style={{ width: '40%', height: '100%', background: 'linear-gradient(90deg, #00E5FF, #FF4FC0 70%, #FFD166)', animation: 'carrega 1.4s ease-in-out infinite' }} />
                    </div>
                </div>
            </div>
        </Scene>
    );
};

export const MissingRoomScreen: React.FC<{ onExit: () => void }> = ({ onExit }) => {
    const { t } = useLanguage();
    return (
        <Scene>
            <TopBar />
            <div className="recado">
                <svg aria-hidden="true" viewBox="480 290 480 300" style={{ width: 'min(480px, 86vw)' }}>
                    <Slab cx={720} cy={430} hw={220} hh={122} depth={26} />
                    <path d="M720 369L830 430L720 491L610 430Z" fill="#1D1147" stroke="#FFFFFF" strokeOpacity="0.7" strokeDasharray="6 7" />
                </svg>
                <h1 className="tt">{t.missing_title}</h1>
                <p style={{ fontSize: 19 }}>{t.missing_text}</p>
                <button type="button" className="bt p" onClick={onExit}>{t.missing_button}</button>
            </div>
        </Scene>
    );
};
