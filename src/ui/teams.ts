import { fill } from '../i18n';
import type { Translation } from '../i18n';

/** Vitórias de cada dupla nesta sala. Só vale com quatro jogadores. */
export interface TeamWins { red?: number; blue?: number }

export const winsText = (n: number, t: Translation) => (n === 1 ? t.wins_1 : fill(t.wins_n, { n }));
