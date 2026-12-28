import type { FirestoreGame } from '../../types/firebase';

/** Vitórias do jogador nesta sala. O campo wins vem da frente BACK (feat/back). */
export const winsOf = (game: FirestoreGame, uid: string): number =>
    (game as FirestoreGame & { wins?: Record<string, number> }).wins?.[uid] ?? 0;
