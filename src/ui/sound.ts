import { useSyncExternalStore } from 'react';

const KEY = 'game_muted';
const listeners = new Set<() => void>();
let muted = localStorage.getItem(KEY) === '1';

export type SoundName = 'beep-counter' | 'card-minus' | 'game-over' | 'game-win' | 'your-turn';

export function playSound(name: SoundName) {
    if (muted) return;
    const audio = new Audio(`/sounds/notification-${name}.mp3`);
    audio.volume = 0.6;
    // O navegador bloqueia som antes do primeiro clique; não é um erro.
    audio.play().catch(() => undefined);
}

export function toggleMuted() {
    muted = !muted;
    localStorage.setItem(KEY, muted ? '1' : '0');
    listeners.forEach(fn => fn());
}

export function useMuted(): boolean {
    return useSyncExternalStore(
        fn => { listeners.add(fn); return () => listeners.delete(fn); },
        () => muted
    );
}
