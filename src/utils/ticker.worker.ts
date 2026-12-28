// Only keeps time; the work happens in the page. See steady-interval.ts
self.onmessage = (event: MessageEvent<number>) => {
    setInterval(() => self.postMessage(null), event.data);
};
