import type { FirestoreGame, FirestorePlayer } from '../../types/firebase';
import type { Team } from '../../types/game.types';

/** Jogadores de verdade na sala. Registros sem nome são restos de quem já saiu. */
export function seatedPlayers(game: FirestoreGame): FirestorePlayer[] {
    return Object.values(game.players ?? {})
        .filter(p => p?.name)
        .sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.name.localeCompare(b.name));
}

/** Cores ilustrativas dos lugares antes do sorteio: em quatro, são duas duplas. */
export const seatTeams = (count: number): Team[] =>
    count === 4 ? ['red', 'blue', 'red', 'blue'] : count === 3 ? ['red', 'blue', 'green'] : ['red', 'blue'];
