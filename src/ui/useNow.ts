import { useEffect, useState } from 'react';

/** Relógio que redesenha a tela algumas vezes por segundo enquanto estiver ligado. */
export function useNow(active: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!active) return;
        const id = setInterval(() => setNow(Date.now()), 250);
        return () => clearInterval(id);
    }, [active]);
    return now;
}
