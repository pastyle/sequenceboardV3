import React, { useLayoutEffect, useRef, useState } from 'react';
import { fill, useLanguage } from '../i18n';
import { pieceName } from '../ui/pieces';
import { Board3D } from './board3d';
import type { Board3DProps, Insets, Vista } from './board3d';

export type BoardView = Vista;

interface GameBoardProps extends Omit<Board3DProps, 'insets' | 'describeCell' | 'className' | 'style'> {
    dimmed?: boolean;
}

/**
 * Board3D ocupando a tela toda, atrás da interface, para o raio e a torre voando não serem cortados.
 * O tabuleiro em si se ajusta ao espaço livre, que é o elemento .tab.
 */
export const GameBoard: React.FC<GameBoardProps> = ({ dimmed, ...board }) => {
    const { t } = useLanguage();
    const free = useRef<HTMLDivElement>(null);
    const [insets, setInsets] = useState<Insets>();

    useLayoutEffect(() => {
        const el = free.current;
        const screen = el?.parentElement;
        if (!el || !screen) return;
        const measure = () => setInsets({
            top: el.offsetTop,
            left: el.offsetLeft,
            right: screen.clientWidth - el.offsetLeft - el.offsetWidth,
            bottom: screen.clientHeight - el.offsetTop - el.offsetHeight,
        });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        observer.observe(screen);
        return () => observer.disconnect();
    }, []);

    return (
        <>
            <div ref={free} className="tab" aria-hidden="true" />
            <div className="tab3d" style={{ opacity: dimmed ? 0.35 : 1 }}>
                {insets && (
                    <Board3D
                        {...board}
                        insets={insets}
                        describeCell={(card, owner, valid) => [
                            pieceName(card, t),
                            owner ? fill(t.game_cellTower, { team: t[`team_${owner}`] }) : t.game_cellFree,
                            valid === 'place' && t.game_cellPlace,
                            valid === 'remove' && t.game_cellRemove,
                        ].filter(Boolean).join(', ')}
                    />
                )}
            </div>
        </>
    );
};
