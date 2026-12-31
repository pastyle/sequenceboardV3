export type GameStatus = 'waiting' | 'playing' | 'finished';

export interface Position {
    r: number;
    c: number;
}

export interface Card {
    suit: string;
    rank: string;
    twoEyed: boolean;
    oneEyed: boolean;
}

export interface FirestorePlayer {
    uid: string;
    name: string;
    isHost: boolean;
    status: 'online' | 'offline';
    lastSeen: number;
    team?: number;
    hand?: string[];
    color?: string;
    isBot?: boolean; // A bot is playing this seat right now
    cpu?: boolean; // Added by the host as a bot: there is no person behind this seat
}

export interface Move {
    playerId: string;
    position: Position;
    card: string;
    type: 'place' | 'remove';
    timestamp?: number; // Absent in games saved before this field existed
    removedTeam?: number;
}

export interface FirestoreGame {
    id?: string;
    roomId: string;
    status: GameStatus;
    maxPlayers: number;
    turnSeconds?: number; // Absent in rooms created before it could be chosen
    hardcore?: boolean; // The board doesn't show where the selected piece fits
    players: Record<string, FirestorePlayer>;
    createdAt: number;
    turnStartedAt?: number;

    // Game State
    board: string[] | number[] | string[][]; // Can be flat array in DB or 2D in memory
    deck: string[];
    discardPile: string[];
    currentTurn?: string; // playerUid
    currentPlayerIndex: number;
    winner: string | null;
    lastMove?: Move;
    turnOrder?: string[];
    winnerTeam?: number | string;
    winningSequence?: Position[];
    // Games won in this room; both survive rematches
    wins?: Record<string, number>; // By playerUid, games with 2 or 3 players
    teamWins?: { red?: number; blue?: number }; // Games with 4 players

    // Lobby
    isPrivate?: boolean;
    password?: string; // Only in rooms created before passwords were hashed
    passwordSalt?: string;
    passwordHash?: string;
}
