import React from 'react';
import { useLanguage } from '../i18n';
import type { Language } from '../i18n';
import { Icon } from './Icon';
import { SHAPE_LIST } from './pieces';
import { toggleMuted, useMuted } from './sound';

const FLOATING = [
    { shape: 0, left: '4%', top: '58%', size: 76, time: 7 },
    { shape: 3, left: '16%', top: '31%', size: 48, time: 9 },
    { shape: 1, left: '90%', top: '49%', size: 68, time: 11 },
    { shape: 2, left: '82%', top: '75%', size: 60, time: 13 },
    { shape: 3, left: '69%', top: '8%', size: 52, time: 7 },
    { shape: 2, left: '28%', top: '12%', size: 44, time: 9 },
    { shape: 1, left: '37%', top: '89%', size: 48, time: 11 },
    { shape: 0, left: '65%', top: '92%', size: 40, time: 13 },
];

export const Scene: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
    <div className={`cena ${className}`}>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
            <div className="chao" />
            {FLOATING.map((f, i) => (
                <svg key={i} className="solta" width={f.size} height={f.size} viewBox="-54 -54 108 108" style={{ left: f.left, top: f.top, animationDuration: `${f.time}s` }}>
                    <path d={SHAPE_LIST[f.shape].path} fill="none" stroke={SHAPE_LIST[f.shape].color} strokeWidth="5" />
                </svg>
            ))}
        </div>
        {children}
    </div>
);

export const Logo: React.FC<{ size?: string }> = ({ size }) => (
    <span className="logo" style={size ? { fontSize: size } : undefined}>SEQUENC<span>.IA</span></span>
);

const LANGUAGES: { code: Language; label: string; name: string }[] = [
    { code: 'pt-BR', label: 'PT', name: 'Português' },
    { code: 'en-US', label: 'EN', name: 'English' },
    { code: 'es-ES', label: 'ES', name: 'Español' },
];

export const SettingsButtons: React.FC = () => {
    const { t, language, setLanguage } = useLanguage();
    const muted = useMuted();
    const index = LANGUAGES.findIndex(l => l.code === language);
    const next = LANGUAGES[(index + 1) % LANGUAGES.length];

    const toggleFullscreen = () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
        else document.documentElement.requestFullscreen?.().catch(() => undefined);
    };

    return (
        <>
            <button type="button" className="bt i" aria-label={muted ? t.ui_soundOn : t.ui_soundOff} onClick={toggleMuted}>
                <Icon name={muted ? 'muted' : 'sound'} />
            </button>
            {document.fullscreenEnabled && (
                <button type="button" className="bt i" aria-label={t.ui_fullscreen} onClick={toggleFullscreen}><Icon name="fullscreen" /></button>
            )}
            <button type="button" className="bt i" aria-label={`${t.ui_language}: ${LANGUAGES[index].name}`} title={next.name} onClick={() => setLanguage(next.code)}>
                {LANGUAGES[index].label}
            </button>
        </>
    );
};

export const TopBar: React.FC<{ onBack?: () => void; children?: React.ReactNode; actions?: React.ReactNode }> = ({ onBack, children, actions }) => {
    const { t } = useLanguage();
    return (
        <header className="topo">
            <div className="topo-lado">
                {onBack && <button type="button" className="bt i" aria-label={t.ui_back} onClick={onBack}><Icon name="back" /></button>}
                <Logo size="clamp(23px, 2.4vw, 34px)" />
                {children}
            </div>
            <div className="topo-botoes"><SettingsButtons />{actions}</div>
        </header>
    );
};
