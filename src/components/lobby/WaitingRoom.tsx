import React, { useState } from 'react';
import { DEFAULT_TURN_SECONDS } from '../../game/config';
import { getPairs } from '../../game/engine';
import { fill, useLanguage } from '../../i18n';
import type { FirestoreGame, FirestorePlayer } from '../../types/firebase';
import { Icon } from '../../ui/Icon';
import { TEAM_LOOK } from '../../ui/pieces';
import { Scene, TopBar } from '../../ui/Scene';
import { Slab, Tower } from '../../ui/Tower';
import { seatedPlayers, seatTeams } from './seats';

interface WaitingRoomProps {
    game: FirestoreGame;
    currentUserUid?: string;
    onStartGame: () => void;
    onLeaveGame: () => void;
    onAddBot: () => Promise<void>;
    onRemoveBot: (uid: string) => Promise<void>;
    loading?: boolean;
}

// Lugares na mesa, em unidades do desenho (900 x 600): torre em (x, y) e a etiqueta logo abaixo.
const SPOTS = [{ x: 200, y: 280 }, { x: 450, y: 160 }, { x: 700, y: 280 }, { x: 450, y: 410 }];
const ORDER: Record<number, number[]> = { 2: [0, 2], 3: [0, 2, 3], 4: [0, 1, 2, 3] };

export const WaitingRoom: React.FC<WaitingRoomProps> = ({ game, currentUserUid, onStartGame, onLeaveGame, onAddBot, onRemoveBot, loading }) => {
    const { t } = useLanguage();
    const [copied, setCopied] = useState(false);
    const [seating, setSeating] = useState(false);
    const players = seatedPlayers(game);
    // Em duplas, os parceiros ficam de frente (lugares 0 e 2, 1 e 3). Antes disso, as cores são só ilustrativas.
    const pairs = getPairs(game);
    const seated = pairs ? [pairs.red[0], pairs.blue[0], pairs.red[1], pairs.blue[1]] : players;
    const seats = seatTeams(game.maxPlayers).map((team, i) => ({ team, player: seated[i] as FirestorePlayer | undefined }));
    const spots = ORDER[game.maxPlayers] ?? ORDER[4];
    const missing = Math.max(0, game.maxPlayers - players.length);
    const host = players.find(p => p.isHost);
    const isHost = !!host && host.uid === currentUserUid;
    const canStart = players.length >= 2;
    const label = (p: FirestorePlayer) => (p.uid === currentUserUid ? t.wait_you : p.name);
    const wins = (p: FirestorePlayer) => game.wins?.[p.uid] ?? 0;
    const score = pairs
        ? (['red', 'blue'] as const).map(team => {
            const duo = pairs[team];
            return { team, name: t[`teamName_${team}`], sub: fill(t.wait_and, { a: label(duo[0]), b: label(duo[1]) }), wins: game.teamWins?.[team] ?? 0 };
        })
        : seats.flatMap(({ team, player }) => (player ? [{ team, name: label(player), sub: '', wins: wins(player) }] : []));

    const changeBots = (change: Promise<void>) => {
        setSeating(true);
        change.finally(() => setSeating(false));
    };

    const copy = () => {
        navigator.clipboard.writeText(game.roomId).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }).catch(() => undefined);
    };

    const title = pairs ? t.wait_titleTeams : missing === 0 ? t.wait_title0 : missing === 1 ? t.wait_title1 : fill(t.wait_titleN, { n: missing });

    return (
        <Scene>
            <TopBar onBack={onLeaveGame} />
            <main className="espera">
                <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <h1 className="tt" style={{ fontSize: 'clamp(32px, 3.4vw, 46px)' }}>{title}</h1>
                    <div className="pn campo" style={{ padding: '20px 22px 24px', gap: 14 }}>
                        <span className="lb">{t.wait_code}</span>
                        <span style={{ font: "italic 900 52px/1 'Exo 2', sans-serif", letterSpacing: '0.06em', color: '#FFD166' }}>{game.roomId}</span>
                        <button type="button" className="bt" onClick={copy}><Icon name="copy" />{copied ? t.wait_copied : t.wait_copy}</button>
                    </div>
                </section>
                <div>
                    <div className="mesa-lugares">
                        <svg aria-hidden="true" viewBox="0 0 900 600" style={{ display: 'block', width: '100%' }}>
                            <ellipse cx="450" cy="370" rx="450" ry="230" fill="url(#glow)" />
                            <Slab cx={450} cy={290} hw={410} hh={228} depth={46} />
                            <path d="M450 85L818 290L450 495L82 290Z" fill="none" stroke="rgba(255,255,255,0.25)" />
                            {pairs && (
                                <g strokeWidth="4" strokeDasharray="3 10" strokeLinecap="round">
                                    <path d="M275 280H625" stroke="#FF8FD6" />
                                    <path d="M450 200V370" stroke="#8CC6FF" />
                                </g>
                            )}
                            {spots.map((spot, i) => (
                                <g key={i} transform={`translate(${SPOTS[spot].x} ${SPOTS[spot].y})`}>
                                    {seats[i].player
                                        ? <g opacity={seats[i].player?.status === 'online' || seats[i].player?.cpu ? 1 : 0.4}><Tower team={seats[i].team} size={56} height={150} stroke={5} rising /></g>
                                        : <path d="M0 -28L50 0L0 28L-50 0Z" fill="rgba(20,12,66,0.45)" stroke="#FFFFFF" strokeOpacity="0.7" strokeDasharray="5 6" />}
                                </g>
                            ))}
                        </svg>
                        {spots.map((spot, i) => {
                            const { player, team } = seats[i];
                            const at = { left: `${SPOTS[spot].x / 9}%`, top: `${(SPOTS[spot].y + 42) / 6}%` };
                            if (!player && isHost) return (
                                <div key={i} className="lugar" style={{ ...at, padding: 0 }}>
                                    <button type="button" className="bt m" style={{ width: '100%', padding: '0 8px 8px' }} disabled={seating || loading} aria-label={t.wait_addBot} onClick={() => changeBots(onAddBot())}><Icon name="plus" size={20} />Bot</button>
                                </div>
                            );
                            if (!player) return <div key={i} className="lugar lb" style={{ ...at, color: '#FFFFFF' }}>{t.wait_free}</div>;
                            const status = player.cpu ? (pairs ? t[`teamName_${team}`] : t.wait_bot) : player.status !== 'online' ? t.wait_offline : pairs ? t[`teamName_${team}`] : player.isHost ? t.wait_host : t.wait_ready;
                            return (
                                <div key={i} className="pn lugar" style={{ ...at, '--b': TEAM_LOOK[team].gradient } as React.CSSProperties}>
                                    <div className="nome">{label(player)}</div>
                                    {!(player.cpu && isHost) && <div className="suave" style={{ fontSize: 15, lineHeight: 1.3 }}>{status}</div>}
                                    {player.cpu && isHost && <button type="button" className="tirar" disabled={seating || loading} aria-label={fill(t.wait_removeBot, { name: player.name })} onClick={() => changeBots(onRemoveBot(player.uid))}>{t.wait_remove}</button>}
                                </div>
                            );
                        })}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, marginTop: 'clamp(12px, calc(44px - 2vw), 36px)', textAlign: 'center' }}>
                        {isHost && (
                            <button type="button" className="bt p g" onClick={onStartGame} disabled={!canStart || loading} style={{ minWidth: 'min(380px, 100%)' }}>
                                <Icon name="play" />{loading ? t.wait_starting : fill(t.wait_start, { n: Math.max(2, players.length) })}
                            </button>
                        )}
                        {!isHost && host && (
                            <div className="pn aguarda" role="status">
                                <span className="aguarda-luz" aria-hidden="true"><i /><i /><i /></span>
                                <strong>{t.wait_forHostTitle}</strong>
                                <span className="aguarda-quem">{fill(t.wait_forHost, { name: host.name })}</span>
                            </div>
                        )}
                        <span className={isHost ? '' : 'suave'}>
                            {canStart ? `${pairs ? t.wait_facing : t[`wait_mode${players.length}`]}${pairs ? '' : ` ${t.wait_colors}`}` : isHost ? t.wait_needTwoHost : t.wait_needTwo}
                        </span>
                        <span className="suave">{fill(t.wait_turn, { n: game.turnSeconds ?? DEFAULT_TURN_SECONDS })}</span>
                        {game.hardcore && <span className="suave">{t.wait_hardcore}</span>}
                    </div>
                </div>
                <section className="pn vitorias">
                    <h2 className="tt" style={{ fontSize: 26 }}>{t.wait_wins}</h2>
                    {score.map((row, i) => (
                        <div key={i} className="vitorias-linha">
                            <svg aria-hidden="true" width="44" height="50" viewBox="-30 -48 60 66" style={{ flex: 'none' }}><Tower team={row.team} size={20} height={42} stroke={2} /></svg>
                            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
                                <div className="nome" style={{ fontSize: 21 }}>{row.name}</div>
                                {row.sub && <div className="suave" style={{ fontSize: 14 }}>{row.sub}</div>}
                            </div>
                            <span className="vitorias-n" style={{ color: row.wins ? '#FFD166' : '#C9C0F2' }}>{row.wins}</span>
                        </div>
                    ))}
                </section>
            </main>
        </Scene>
    );
};
