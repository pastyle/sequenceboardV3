import type { FirestoreGame, FirestorePlayer } from '../../types/firebase';
import type { Team } from '../../types/game.types';

/** Jogadores de verdade na sala. Registros sem nome são restos de quem já saiu. */
export function seatedPlayers(game: FirestoreGame): FirestorePlayer[] {
    return Object.values(game.players ?? {})
        .filter(p => p?.name)
        .sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.name.localeCompare(b.name));
}

const TEAM_ID: Record<Team, number> = { red: 1, blue: 2, green: 3 };

/** Cores ilustrativas dos lugares antes do sorteio: em quatro, são duas duplas. */
export const seatTeams = (count: number): Team[] =>
    count === 4 ? ['red', 'blue', 'red', 'blue'] : count === 3 ? ['red', 'blue', 'green'] : ['red', 'blue'];

export interface Seat { player?: FirestorePlayer; team: Team }

/**
 * Lugares da mesa. Quem já tem time (revanche, ou sala de quatro completa) fica com a cor dele;
 * os outros recebem as que sobram. Em quatro, os parceiros caem em lugares de frente (0 e 2, 1 e 3).
 */
export function tableSeats(players: FirestorePlayer[], maxPlayers: number): Seat[] {
    const seats: Seat[] = seatTeams(maxPlayers).map(team => ({ team }));
    const waiting = players.filter(player => {
        const seat = seats.find(s => !s.player && player.team === TEAM_ID[s.team]);
        if (seat) seat.player = player;
        return !seat;
    });
    waiting.forEach(player => {
        const seat = seats.find(s => !s.player);
        if (seat) seat.player = player;
    });
    return seats;
}

export const teamsAreSet = (players: FirestorePlayer[], maxPlayers: number) =>
    players.length === maxPlayers && tableSeats(players, maxPlayers).every(s => s.player?.team === TEAM_ID[s.team]);
