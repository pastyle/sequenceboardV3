/**
 * setInterval that keeps its pace while the tab is in the background.
 *
 * After about five minutes hidden, Chrome runs a page's timers only once a
 * minute, which made players in another tab look disconnected. Timers inside a
 * worker are not slowed down, so a worker keeps the time and the page reacts.
 *
 * Returns a function that stops it.
 */
export const steadyInterval = (callback: () => void, ms: number): (() => void) => {
    let fallbackId: ReturnType<typeof setInterval> | undefined;
    const startFallback = () => { fallbackId ??= setInterval(callback, ms); };

    if (typeof Worker === 'undefined') {
        startFallback();
        return () => clearInterval(fallbackId);
    }

    const worker = new Worker(new URL('./ticker.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = callback;
    worker.onerror = startFallback; // The worker file could not be loaded
    worker.postMessage(ms);
    return () => {
        worker.onerror = null;
        worker.terminate();
        clearInterval(fallbackId);
    };
};
