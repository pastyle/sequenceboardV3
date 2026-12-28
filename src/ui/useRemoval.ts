import { useEffect, useState } from 'react';
import type { Move } from '../types/firebase';
import type { Team } from '../types/game.types';
import { TEAM_BY_NUMBER } from './pieces';

export interface Removal {
    row: number;
    col: number;
    team: Team;
    playerId: string;
}

export const REMOVAL_MS = 3000;

const moveKey = (m?: Move) => (m ? `${m.playerId}|${m.position.r}|${m.position.c}|${m.type}|${m.card}|${m.timestamp ?? ''}` : '');

/** Devolve a remoção enquanto a animação dela dura. A jogada que já estava na mesa ao abrir a tela não conta. */
export function useRemoval(lastMove?: Move): Removal | null {
    const key = moveKey(lastMove);
    const [seenKey, setSeenKey] = useState(key);
    const [removal, setRemoval] = useState<Removal | null>(null);

    if (key !== seenKey) {
        setSeenKey(key);
        const team = lastMove?.removedTeam ? TEAM_BY_NUMBER[lastMove.removedTeam] : undefined;
        if (lastMove?.type === 'remove' && team) {
            setRemoval({ row: lastMove.position.r, col: lastMove.position.c, team, playerId: lastMove.playerId });
        }
    }

    useEffect(() => {
        if (!removal) return;
        const id = setTimeout(() => setRemoval(null), REMOVAL_MS);
        return () => clearTimeout(id);
    }, [removal]);

    return removal;
}
