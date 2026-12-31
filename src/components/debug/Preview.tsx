import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BOARD_MATRIX } from '../../game/constants';
import { createDeck } from '../../game/deck';
import { isValidMove } from '../../game/rules';
import { checkWin } from '../../game/sequence';
import type { FirestoreGame, Move } from '../../types/firebase';
import type { BoardState, GameState, Player, Team } from '../../types/game.types';
import { hasAnyValidMove } from '../../utils/move-detection';
import { WaitingRoom } from '../lobby/WaitingRoom';
import { MatchView } from '../MatchView';

// Partida de mentira para conferir o visual, sem Firebase. Só existe em desenvolvimento, em /previa.
// Opções: ?jogadores=2|3|4 e ?estado=caiu|semjogada|vitoria|derrota|espera|aguarda, e &hardcore=1

const TEAM_NUMBER: Record<Team, number> = { red: 1, blue: 2, green: 3 };
const NAMES = ['Paulo', 'Bia', 'Téo', 'Nina'];
const START: Record<Team, number[][]> = {
    red: [[2, 2], [2, 3], [2, 4], [2, 5], [6, 6]],
    blue: [[3, 7], [4, 7], [5, 7], [6, 3], [8, 4]],
    green: [[1, 5], [7, 5], [4, 3], [5, 2], [8, 8]],
};

function initial(count: number, mode: string | null): GameState {
    const teams: Team[] = count === 3 ? ['red', 'blue', 'green'] : count === 4 ? ['red', 'blue', 'red', 'blue'] : ['red', 'blue'];
    const board: BoardState = BOARD_MATRIX.map(line => line.map(card => ({ card, owner: null, isLocked: false })));
    teams.forEach(team => START[team].forEach(([r, c]) => { board[r][c].owner = team; }));
    const players: Player[] = teams.map((team, i) => ({
        id: i + 1, uid: `p${i}`, name: NAMES[i], team, isHost: i === 0, wins: count === 4 ? [2, 1, 2, 1][i] : [2, 1, 0][i], connectionStatus: 'online',
        hand: ['6♦', '10♥', 'K♠', 'J♣', 'J♠', '3♥', 'Q♣'].slice(0, count === 4 ? 6 : 7),
    }));
    if (mode === 'caiu') {
        players[1] = { ...players[1], connectionStatus: 'offline', lastSeen: Date.now() - 8000 };
        if (players[2]) players[2] = { ...players[2], connectionStatus: 'offline', isBot: true };
    }
    if (mode === 'semjogada') {
        players[0].hand = ['2♦', '2♦'];
        [[2, 2], [5, 9], [0, 0], [0, 9], [9, 0], [9, 9]].forEach(([r, c]) => { board[r][c].owner = 'blue'; });
    }
    let winner: Team | null = null;
    let line: number[][] = [];
    if (mode === 'vitoria') { winner = 'red'; line = [[2, 2], [2, 3], [2, 4], [2, 5], [2, 6]]; }
    if (mode === 'derrota') { winner = 'blue'; line = [[3, 7], [4, 7], [5, 7], [6, 7], [7, 7]]; }
    line.forEach(([r, c]) => { board[r][c].owner = winner; });
    return { deck: createDeck().slice(0, 68), players, currentPlayerIndex: 0, board, selectedCardIndex: -1, winner, winningCells: line.map(([row, col]) => ({ row, col })) };
}

const Preview: React.FC = () => {
    const [params] = useSearchParams();
    const count = Number(params.get('jogadores')) || 3;
    const mode = params.get('estado');
    const hardcore = params.has('hardcore');
    const [state, setState] = useState(() => initial(count, mode));
    const [lastMove, setLastMove] = useState<Move>();
    const [startedAt, setStartedAt] = useState(() => Date.now());
    const [teamWins, setTeamWins] = useState({ red: 2, blue: 1 });
    const [refused, setRefused] = useState(false);

    const me = state.players[0];
    const isMyTurn = state.currentPlayerIndex === 0 && !state.winner;

    const play = (index: number, cardIndex: number, row: number, col: number, forced?: string) => {
        const player = state.players[index];
        const card = forced ?? player.hand[cardIndex];
        const move = isValidMove(card, row, col, state.board, player.team);
        if (!move.isValid || !move.type) return;
        const removed = state.board[row][col].owner;
        const board = state.board.map(line => line.map(cell => ({ ...cell })));
        board[row][col].owner = move.type === 'place' ? player.team : null;
        const win = move.type === 'place' ? checkWin(board, { row, col }, player.team) : null;
        const deck = [...state.deck];
        const hand = player.hand.filter((_, i) => i !== cardIndex).concat(deck.pop() ?? []);
        setState({
            ...state, board, deck, selectedCardIndex: -1,
            players: state.players.map((p, i) => ({ ...p, hand: i === index ? hand : p.hand, wins: (p.wins ?? 0) + Number(!!win?.isWin && p.team === player.team) })),
            currentPlayerIndex: (index + 1) % state.players.length,
            winner: win?.isWin ? player.team : null,
            winningCells: win?.isWin ? win.sequence : [],
        });
        if (win?.isWin && player.team !== 'green') setTeamWins({ ...teamWins, [player.team]: teamWins[player.team] + 1 });
        setLastMove({ playerId: player.uid!, position: { r: row, c: col }, card, type: move.type, timestamp: Date.now(), ...(removed && { removedTeam: TEAM_NUMBER[removed] }) });
        setStartedAt(Date.now());
    };

    // Os rivais não jogam sozinhos: o botão abaixo faz a jogada de quem está na vez.
    const rivalMove = (kind: 'place' | 'remove') => {
        const index = state.currentPlayerIndex;
        const player = state.players[index];
        const card = kind === 'place' ? 'J♣' : 'J♠';
        const target = state.board.flatMap((line, r) => line.map((_, c) => [r, c]))
            .filter(([r, c]) => isValidMove(card, r, c, state.board, player.team).isValid && (kind === 'place' || state.board[r][c].owner === me.team));
        if (!target.length) return;
        const [r, c] = target[Math.floor(Math.random() * target.length)];
        play(index, 0, r, c, card);
    };

    if (mode === 'espera' || mode === 'aguarda') {
        const game = {
            roomId: 'K7M2QX', status: 'waiting', maxPlayers: count, hardcore, wins: Object.fromEntries(state.players.map(p => [p.uid, p.wins])), teamWins,
            players: Object.fromEntries(state.players.map(p => [p.uid, { ...p, status: 'online', color: p.team }])),
        } as unknown as FirestoreGame;
        return <WaitingRoom game={game} currentUserUid={mode === 'aguarda' ? 'p1' : 'p0'} onStartGame={() => undefined} onAddBot={async () => undefined} onRemoveBot={async () => undefined} onLeaveGame={() => { window.location.href = '/'; }} />;
    }

    return (
        <>
            <MatchView
                roomId="PREVIA" state={state} localPlayer={me} isMyTurn={isMyTurn} hardcore={hardcore} turnStartedAt={startedAt} lastMove={lastMove} teamWins={teamWins}
                canDiscard={isMyTurn && !hasAnyValidMove(me, state.board)} notYourTurn={refused}
                onPick={i => {
                    if (!isMyTurn) { setRefused(true); setTimeout(() => setRefused(false), 2000); return; }
                    setState({ ...state, selectedCardIndex: state.selectedCardIndex === i ? -1 : i });
                }}
                onCell={(r, c) => { if (isMyTurn && state.selectedCardIndex >= 0) play(0, state.selectedCardIndex, r, c); }}
                onDiscard={() => setState({ ...state, selectedCardIndex: -1, currentPlayerIndex: 1 })}
                onRestart={() => { setState(initial(count, null)); setLastMove(undefined); setStartedAt(Date.now()); }}
                onRoom={() => { window.location.href = `/previa?jogadores=${count}&estado=espera`; }}
                onExit={() => { window.location.href = '/'; }}
            />
            {!isMyTurn && !state.winner && (
                <div style={{ position: 'fixed', zIndex: 80, left: '50%', top: 8, transform: 'translateX(-50%)', display: 'flex', gap: 6 }}>
                    <button type="button" className="bt m" onClick={() => rivalMove('place')}>Rival joga</button>
                    <button type="button" className="bt m" onClick={() => rivalMove('remove')}>Rival me remove</button>
                </div>
            )}
        </>
    );
};

export default Preview;
