import React, { useEffect, useRef, useState } from 'react';
import type { GameState, Player } from '../types/game.types';
import type { Move } from '../types/firebase';
import { isValidMove } from '../game/rules';
import { fill, useLanguage } from '../i18n';
import { GameBoard } from './GameBoard';
import type { BoardView } from './GameBoard';
import { GameOver } from '../ui/GameOver';
import { Icon } from '../ui/Icon';
import { PieceHand } from '../ui/PieceHand';
import { PlayerPanel } from '../ui/PlayerPanel';
import { RemovalShow } from '../ui/RemovalShow';
import { Scene, TopBar } from '../ui/Scene';
import { pieceInfo, pieceName, TEAM_LOOK } from '../ui/pieces';
import { DEFAULT_TURN_SECONDS } from '../game/config';
import { winsText } from '../ui/teams';
import type { TeamWins } from '../ui/teams';
import { playSound } from '../ui/sound';
import { useNow } from '../ui/useNow';
import { useRemoval } from '../ui/useRemoval';
import type { Removal } from '../ui/useRemoval';

export interface MatchViewProps {
    roomId: string;
    state: GameState;
    localPlayer?: Player;
    isMyTurn: boolean;
    turnStartedAt?: number;
    turnSeconds?: number;
    hardcore?: boolean;
    lastMove?: Move;
    teamWins?: TeamWins;
    canDiscard: boolean;
    notYourTurn: boolean;
    onPick: (index: number) => void;
    onCell: (row: number, col: number) => void;
    onDiscard: () => void;
    onRestart: () => void;
    onRoom: () => void;
    onExit: () => void;
}

export const MatchView: React.FC<MatchViewProps> = ({
    roomId, state, localPlayer, isMyTurn, turnStartedAt, turnSeconds = DEFAULT_TURN_SECONDS, hardcore, lastMove, teamWins, canDiscard, notYourTurn,
    onPick, onCell, onDiscard, onRestart, onRoom, onExit
}) => {
    const { t } = useLanguage();
    const { players, board, winner } = state;
    const [view, setView] = useState<BoardView>(() => (window.innerWidth < 900 ? 'cima' : '3d'));
    const [cameraMoved, setCameraMoved] = useState(false);
    const [recenter, setRecenter] = useState(0);
    const [hovered, setHovered] = useState<string | null>(null);
    const [warning, setWarning] = useState('');
    const [leaving, setLeaving] = useState(false);
    const [online, setOnline] = useState(navigator.onLine);
    const [grudge, setGrudge] = useState<Removal | null>(null);

    const removal = useRemoval(lastMove);
    const [seenRemoval, setSeenRemoval] = useState<Removal | null>(null);
    if (removal !== seenRemoval) {
        setSeenRemoval(removal);
        if (removal && removal.team === localPlayer?.team) setGrudge(removal);
        if (removal) setRecenter(recenter + 1); // Com zoom, a explosão poderia ficar fora da tela.
    }
    const [seenWinner, setSeenWinner] = useState(winner);
    if (winner !== seenWinner) {
        setSeenWinner(winner);
        setRecenter(recenter + 1);
    }

    const current = players[state.currentPlayerIndex];
    const now = useNow(!winner);
    const seconds = turnStartedAt ? Math.min(turnSeconds, Math.max(0, turnSeconds - (now - turnStartedAt) / 1000)) : turnSeconds;

    // ----- Sons -----
    const wholeSecond = Math.ceil(seconds);
    useEffect(() => {
        if (isMyTurn && !winner && wholeSecond > 0 && wholeSecond <= 5) playSound('beep-counter');
    }, [wholeSecond, isMyTurn, winner]);
    useEffect(() => { if (isMyTurn && !winner) playSound('your-turn'); }, [isMyTurn, winner]);
    useEffect(() => { if (removal) playSound('card-minus'); }, [removal]);
    const myTeam = localPlayer?.team;
    useEffect(() => { if (winner) playSound(winner === myTeam ? 'game-win' : 'game-over'); }, [winner, myTeam]);

    // ----- Conexão -----
    useEffect(() => {
        const update = () => setOnline(navigator.onLine);
        window.addEventListener('online', update);
        window.addEventListener('offline', update);
        return () => {
            window.removeEventListener('online', update);
            window.removeEventListener('offline', update);
        };
    }, []);

    // ----- Aviso rápido na faixa de dica -----
    const warningTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(warningTimer.current), []);
    const warn = (text: string) => {
        setWarning(text);
        clearTimeout(warningTimer.current);
        warningTimer.current = setTimeout(() => setWarning(''), 2000);
    };

    const selected = localPlayer && state.selectedCardIndex >= 0 ? localPlayer.hand[state.selectedCardIndex] ?? null : null;

    const handleCell = (row: number, col: number) => {
        if (winner) return;
        if (isMyTurn && localPlayer && selected && !isValidMove(selected, row, col, board, localPlayer.team).isValid) {
            warn(t.game_badCell);
            return;
        }
        onCell(row, col);
    };

    const handlePick = (index: number) => {
        setWarning('');
        onPick(index);
    };

    const handleDiscard = () => {
        if (selected) onDiscard();
        else warn(t.game_pickFirst);
    };

    // ----- Textos -----
    let hint = t.game_pick;
    if (!isMyTurn) hint = t.game_hintWait;
    else if (canDiscard) hint = selected ? fill(t.game_hintSwap, { piece: pieceName(selected, t).split(',')[0] }) : t.game_hintNoMove;
    else if (selected) {
        const kind = pieceInfo(selected).kind;
        hint = kind === 'plus' ? t.game_hintPlus : kind === 'minus' ? t.game_hintMinus : hardcore ? t.game_hintHardcore : t.game_hintCell;
    }
    const alert = notYourTurn ? t.game_notYourTurn : warning;

    const pairs = players.length === 4;
    const membersOf = (team: Player['team']) => players.filter(p => p.team === team);
    const teamName = (team: Player['team']) => (pairs ? t[`team_${team}`] : membersOf(team)[0]?.name ?? '');
    const playerName = (uid: string) => players.find(p => p.uid === uid)?.name ?? '';

    let boom: { phrase: string; sub: string } | null = null;
    if (removal) {
        const victim = teamName(removal.team);
        boom = removal.team === myTeam
            ? { phrase: fill(t.boom_victim, { name: playerName(removal.playerId) }), sub: t.boom_victimSub }
            // A casa define a frase, assim todos na mesa leem a mesma.
            : { phrase: fill(t[`boom_${((removal.row + removal.col) % 3) + 1}`], { name: victim }), sub: pairs ? fill(t.boom_subTeam, { team: t[`teamName_${removal.team}`] }) : fill(t.boom_sub, { name: victim }) };
    }

    let endMessage = '';
    if (winner) {
        const mine = winner === myTeam;
        const members = membersOf(winner);
        const wins = winsText((pairs ? teamWins?.[winner as 'red' | 'blue'] : members[0]?.wins) ?? 0, t);
        const team = t[`teamName_${winner}`];
        const partner = members.find(p => p.uid !== localPlayer?.uid);
        if (pairs) {
            endMessage = mine
                ? fill(t.end_teamWon, { names: fill(t.wait_and, { a: t.wait_you, b: partner?.name ?? '' }), team, wins })
                : fill(t.end_otherTeamWon, { team, wins });
        } else {
            endMessage = mine ? fill(t.end_youWon, { wins }) : fill(t.end_otherWon, { name: teamName(winner), wins });
        }
    }

    // Oponentes na ordem de jogada, a partir de quem joga depois de mim. A dupla fica por último, perto da minha mão.
    const me = players.findIndex(p => p.uid && p.uid === localPlayer?.uid);
    const others = players
        .map((_, i) => players[(i + me + 1) % players.length])
        .filter(p => p.uid !== localPlayer?.uid)
        .sort((a, b) => Number(a.team === myTeam) - Number(b.team === myTeam));

    const note = (p: Player) => {
        if (!pairs) return winsText(p.wins ?? 0, t);
        return p.team === myTeam && p.uid !== localPlayer?.uid ? t.game_partner : t[`teamName_${p.team}`];
    };

    const panel = (player: Player, isLocal: boolean) => (
        <PlayerPanel
            player={player} isLocal={isLocal} note={note(player)} turnLimit={turnSeconds}
            seconds={!winner && online && current?.uid === player.uid ? seconds : null}
        />
    );

    const grudgeCard = grudge ? board[grudge.row][grudge.col].card : null;
    const handBorder = isMyTurn ? 'linear-gradient(100deg, #FF4FC0, #FFD166)' : '#4A3BA8';

    return (
        <Scene className={`partida ${pairs ? 'duplas' : ''}`}>
            <TopBar actions={<button type="button" className="bt i" aria-label={t.game_leave} onClick={() => setLeaving(true)}><Icon name="exit" /></button>}>
                <span className="lb codigo" style={{ fontSize: 16 }}>{t.lobby_room} {roomId}</span>
            </TopBar>

            {pairs && (
                <section className="pn times" aria-label={t.wait_wins}>
                    <h2>{t.wait_wins}</h2>
                    <div>
                        <span><strong style={{ color: '#FF8FD6' }}>{teamWins?.red ?? 0}</strong>{t.teamName_red}</span>
                        <i aria-hidden="true" />
                        <span><strong style={{ color: '#8CC6FF' }}>{teamWins?.blue ?? 0}</strong>{t.teamName_blue}</span>
                    </div>
                </section>
            )}

            <div className="rivais">
                {/* No fim de jogo a faixa cobre a parte de baixo: em duplas, fica só o adversário de cima. */}
                {others.map((p, i) => (pairs && winner && i > 0) ? null : <div key={p.uid} className={`rival rival-${i}`}>{panel(p, false)}</div>)}
            </div>

            <GameBoard
                board={board}
                currentPlayer={localPlayer ?? current}
                selectedCard={selected}
                hardcore={hardcore}
                previewCard={winner ? null : hovered}
                lastMove={lastMove}
                winningCells={state.winningCells}
                onCellClick={handleCell}
                vista={view}
                resetCamera={recenter}
                onCameraMove={setCameraMoved}
                dimmed={!online}
            />

            {!winner && localPlayer && (
                <div className="pe">
                    {panel(localPlayer, true)}
                    <section className="pn mao" aria-label={t.game_hand} style={{ '--b': handBorder } as React.CSSProperties}>
                        <div className="pn dica" role="status" style={{ '--b': handBorder, '--in': alert ? '#9C1458' : 'linear-gradient(180deg, #34229A, #1B0F5C)', color: '#FFFFFF' } as React.CSSProperties}>
                            {alert || hint}
                        </div>
                        <PieceHand hand={localPlayer.hand} selectedIndex={state.selectedCardIndex} dimmed={!isMyTurn} onPick={handlePick} onHover={setHovered} />
                    </section>
                    <section className={`pn reserva ${cameraMoved ? 'com-camera' : ''}`}>
                        <svg className="reserva-pilha" aria-hidden="true" width="66" height="70" viewBox="0 0 66 70" style={{ flex: 'none' }}>
                            {[44, 34, 24].map(y => (
                                <g key={y}>
                                    <path d={`M3 ${y}L33 ${y + 16.7}V${y + 23.7}L3 ${y + 7}Z`} fill="url(#slab-left)" />
                                    <path d={`M63 ${y}L33 ${y + 16.7}V${y + 23.7}L63 ${y + 7}Z`} fill="url(#slab-right)" />
                                    <path d={`M33 ${y - 16.7}L63 ${y}L33 ${y + 16.7}L3 ${y}Z`} fill="url(#slab-top)" stroke="rgba(255,255,255,0.35)" />
                                </g>
                            ))}
                        </svg>
                        <div style={{ lineHeight: 1.2 }}>
                            <div style={{ font: "italic 900 clamp(24px, 2.6vw, 38px)/1 'Exo 2', sans-serif" }}>{state.deck.length}</div>
                            <div className="suave" style={{ fontSize: 14 }}>{t.game_pieces}</div>
                        </div>
                        {cameraMoved && (
                            <button type="button" className="bt i centralizar" aria-label={t.game_viewCenter} title={t.game_viewCenter} onClick={() => setRecenter(recenter + 1)}>
                                <Icon name="center" />
                            </button>
                        )}
                        <button type="button" className="bt i" aria-label={`${t.game_viewLabel}: ${view === '3d' ? t.game_viewTop : t.game_view3d}`} onClick={() => setView(view === '3d' ? 'cima' : '3d')} style={{ width: 104, minHeight: 66, fontSize: 16, whiteSpace: 'normal' }}>
                            {view === '3d' ? t.game_viewTop : t.game_view3d}
                        </button>
                    </section>
                    {canDiscard && <button type="button" className="bt p trocar" onClick={handleDiscard}>{t.game_swap}</button>}
                </div>
            )}

            {!winner && !removal && current && (
                <div
                    key={`${current.uid}-${turnStartedAt}`} aria-hidden="true" className="faixa"
                    style={{ background: `linear-gradient(90deg, rgba(${TEAM_LOOK[current.team].rgb},0), ${TEAM_LOOK[current.team].main} 25%, ${current.team === 'red' ? '#FF9A5C' : TEAM_LOOK[current.team].main} 70%, rgba(${TEAM_LOOK[current.team].rgb},0))`, textShadow: '0 6px 0 #1D1147' }}
                >
                    {isMyTurn ? t.game_yourTurn : fill(t.game_turnOf, { name: current.name })}
                </div>
            )}

            {boom && <RemovalShow {...boom} />}

            {grudge && grudgeCard && !removal && !winner && (
                <div className="pn troco" role="status" style={others.length > 2 && window.innerWidth >= 900 ? { bottom: 296 } : undefined}>
                    <h2 style={{ font: "italic 800 24px/1.15 'Exo 2', sans-serif" }}>{fill(t.boom_card, { name: playerName(grudge.playerId) })}</h2>
                    <p style={{ margin: '8px 0 14px' }}>{grudgeCard === 'Joker' ? t.boom_cardCorner : fill(t.boom_cardText, { piece: pieceName(grudgeCard, t) })}</p>
                    <button type="button" className="bt m" onClick={() => setGrudge(null)} style={{ width: '100%' }}>{t.boom_revenge}</button>
                </div>
            )}

            {winner && !removal && (
                <GameOver won={winner === myTeam} message={endMessage} canRestart={!!localPlayer?.isHost} onRoom={onRoom} onRestart={() => { setGrudge(null); onRestart(); }} />
            )}

            {!online && !leaving && (
                <Dialog title={t.game_offlineTitle} text={t.game_offlineText} border="#FF6E8E">
                    <button type="button" className="bt" onClick={onExit}>{t.game_leaveYes}</button>
                    <button type="button" className="bt p" onClick={() => window.location.reload()}>{t.game_retry}</button>
                </Dialog>
            )}
            {leaving && (
                <Dialog title={t.game_leaveTitle} text={winner ? '' : t.game_leaveText}>
                    <button type="button" className="bt" onClick={onExit}>{t.game_leaveYes}</button>
                    <button type="button" className="bt p" autoFocus onClick={() => setLeaving(false)}>{t.game_leaveNo}</button>
                </Dialog>
            )}
        </Scene>
    );
};

const Dialog: React.FC<{ title: string; text: string; border?: string; children: React.ReactNode }> = ({ title, text, border, children }) => (
    <div className="fundo-dialogo">
        <div className="pn dialogo" role="alertdialog" aria-label={title} style={border ? ({ '--b': border } as React.CSSProperties) : undefined}>
            <h2 className="tt">{title}</h2>
            <p>{text}</p>
            <div className="botoes">{children}</div>
        </div>
    </div>
);
