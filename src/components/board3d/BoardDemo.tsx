import React, { useEffect, useRef } from 'react';
import type { BoardEngine, Insets } from './engine';

export interface BoardDemoProps {
    /** Pixels ocupados por textos e botões. O tabuleiro se centra na área livre e some aos poucos atrás deles. */
    insets?: Insets;
    /** Primeiro quadro desenhado. Não dispara sem WebGL: deixe o fundo reserva até lá. */
    onReady?: () => void;
    className?: string;
    style?: React.CSSProperties;
}

const REDUCED = '(prefers-reduced-motion: reduce)';

/** Esmaece as bordas do quadro; do lado coberto por textos, esmaece mais e por mais espaço. */
function edgeMask({ top = 0, right = 0, bottom = 0, left = 0 }: Insets) {
    const side = (px: number) => px > 60 ? { stop: px, alpha: 0.2 } : { stop: 36, alpha: 0 };
    const [l, r, t, b] = [left, right, top, bottom].map(side);
    // Em cima e embaixo só as bordas: o raio e as torres altas precisam desse espaço.
    const across = `linear-gradient(90deg, rgba(0,0,0,${l.alpha}), #000 ${l.stop}px, #000 calc(100% - ${r.stop}px), rgba(0,0,0,${r.alpha}))`;
    const down = `linear-gradient(180deg, transparent, #000 ${Math.min(t.stop, 48)}px, #000 calc(100% - ${Math.min(b.stop, 48)}px), transparent)`;
    return `${across}, ${down}`;
}

/** Tabuleiro da tela inicial: joga sozinho, com câmera de cinema. Só decorativo. */
export const BoardDemo: React.FC<BoardDemoProps> = ({ insets, onReady, className, style }) => {
    const host = useRef<HTMLDivElement>(null);
    const engine = useRef<BoardEngine | null>(null);
    const { top, right, bottom, left } = insets ?? {};
    const latest = useRef({ onReady, insets: { top, right, bottom, left } });
    useEffect(() => { latest.current = { onReady, insets: { top, right, bottom, left } }; });

    useEffect(() => {
        const element = host.current;
        if (!element) return;
        let alive = true;
        let visible = true;
        const motion = window.matchMedia(REDUCED);

        const start = async () => {
            const [{ BoardEngine }, { Showcase }] = await Promise.all([import('./engine'), import('./showcase')]);
            if (!alive) return;
            engine.current?.dispose();
            engine.current = null;
            const reducedMotion = motion.matches;
            const phone = window.matchMedia('(pointer: coarse)').matches;
            const made = new BoardEngine(element, {
                vista: '3d', insets: latest.current.insets, reducedMotion, decorative: true,
                maxFps: phone ? 30 : 60, maxRatio: phone ? 1.5 : 2,
                onReady: () => latest.current.onReady?.(),
            });
            engine.current = made;
            const showcase = new Showcase(state => made.update(state));
            if (reducedMotion) showcase.still();
            else made.setDirector(showcase);
            made.setPaused(!visible);
        };
        const run = () => { start().catch(error => console.warn('BoardDemo: sem WebGL.', error)); };
        run();
        motion.addEventListener('change', run);
        const observer = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            engine.current?.setPaused(!visible);
        });
        observer.observe(element);
        return () => {
            alive = false;
            motion.removeEventListener('change', run);
            observer.disconnect();
            engine.current?.dispose();
            engine.current = null;
        };
    }, []);

    useEffect(() => { engine.current?.setInsets({ top, right, bottom, left }); }, [top, right, bottom, left]);

    const mask = edgeMask({ top, right, bottom, left });
    return (
        <div
            ref={host}
            aria-hidden="true"
            className={className}
            style={{ position: 'relative', width: '100%', height: '100%', pointerEvents: 'none', maskImage: mask, maskComposite: 'intersect', WebkitMaskImage: mask, WebkitMaskComposite: 'source-in', ...style }}
        />
    );
};
