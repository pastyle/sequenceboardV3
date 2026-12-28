import { fill } from '../i18n';
import type { Translation } from '../i18n';

export const winsText = (n: number, t: Translation) => (n === 1 ? t.wins_1 : fill(t.wins_n, { n }));

/** Os dois da dupla somam juntos; se alguém entrou depois, vale o maior número. */
export const teamWins = (members: { wins?: number }[]) => Math.max(0, ...members.map(p => p.wins ?? 0));
