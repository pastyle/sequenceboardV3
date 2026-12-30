import type { FirestoreGame } from '../types/firebase';
import { pickNewHost, realPlayers } from './engine';
import {
    BOT_AFTER_MS, BOT_MOVE_DELAY_MS, OFFLINE_AFTER_MS, DEFAULT_TURN_SECONDS, REMOVE_AFTER_MS, SUSPENDED_AFTER_MS, TURN_GRACE_MS
} from './config';

export type MonitorAction =
    | { type: 'offline' | 'remove' | 'enableBot' | 'disableBot'; uid: string }
    | { type: 'playTurn'; uid: string; turnId: number | undefined }
    | { type: 'skipMissingTurn' | 'promoteHost' };

/**
 * When this browser last saw each value change. Ages are measured with the local
 * clock only, so a player whose computer clock is wrong is not taken for offline.
 */
export interface MonitorClock {
    [key: string]: { value: unknown; since: number };
}

const age = (clock: MonitorClock, key: string, value: unknown, now: number): number => {
    if (!clock[key] || clock[key].value !== value) clock[key] = { value, since: now };
    return now - clock[key].since;
};

/**
 * After this browser was paused (computer asleep, tab frozen) the last known data is
 * old, so the pause must not count as silence from the other players.
 */
const skipPause = (clock: MonitorClock, now: number) => {
    const gap = clock.lastCheck ? now - clock.lastCheck.since : 0;
    if (gap > SUSPENDED_AFTER_MS) Object.values(clock).forEach(entry => { entry.since += gap; });
    clock.lastCheck = { value: null, since: now };
};

/** Decides what any connected player should do to keep the game moving. */
export const planMonitorActions = (
    game: FirestoreGame,
    myUid: string,
    now: number,
    clock: MonitorClock
): MonitorAction[] => {
    const players = realPlayers(game);
    if (!players[myUid]) return [];

    skipPause(clock, now);
    const actions: MonitorAction[] = [];
    const playing = game.status === 'playing' && !game.winnerTeam;

    Object.entries(players).forEach(([uid, player]) => {
        if (player.cpu) return; // Never drops, never comes back
        const idle = age(clock, `seen:${uid}`, player.lastSeen, now);
        if (player.isBot && player.status === 'online') actions.push({ type: 'disableBot', uid });
        if (uid === myUid) return;

        if (player.status === 'online' && idle > OFFLINE_AFTER_MS) actions.push({ type: 'offline', uid });
        // During a game nobody is removed: the bot keeps the seat until they return
        if (playing) {
            if (player.status === 'offline' && !player.isBot && idle > BOT_AFTER_MS) {
                actions.push({ type: 'enableBot', uid });
            }
        } else if (idle > REMOVE_AFTER_MS && (game.status === 'waiting' || !player.isBot)) {
            actions.push({ type: 'remove', uid });
        }
    });

    if (playing) {
        const uid = game.currentTurn;
        const turnAge = age(clock, 'turn', game.turnStartedAt, now);
        const turnLimit = (game.turnSeconds ?? DEFAULT_TURN_SECONDS) * 1000 + TURN_GRACE_MS;
        // Normally the others play for an idle player; against bots only, there is nobody else to do it
        const alone = Object.values(players).every(p => p.uid === myUid || p.isBot);
        if (!uid || !players[uid]) {
            actions.push({ type: 'skipMissingTurn' });
        } else if ((uid !== myUid || alone) && turnAge > (players[uid].isBot ? BOT_MOVE_DELAY_MS : turnLimit)) {
            actions.push({ type: 'playTurn', uid, turnId: game.turnStartedAt });
        }
    }
    if (pickNewHost(game)) actions.push({ type: 'promoteHost' });
    return actions;
};
