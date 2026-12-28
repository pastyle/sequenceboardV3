export const BOT_MOVE_DELAY_MS = 2000; // Bots wait this long before playing
export const TURN_TIMEOUT_MS = 45000; // An idle player's turn is played for them after this
export const OFFLINE_AFTER_MS = 15000; // No heartbeat for this long -> offline
export const BOT_AFTER_MS = 30000; // Offline this long during a game -> bot takes over
export const SUSPENDED_AFTER_MS = 5000; // Checks run every second; a longer gap means this browser was paused
export const REMOVE_AFTER_MS = 60000; // Offline this long outside a game -> removed from the room
export const ABANDONED_ROOM_MS = 10 * 60 * 1000; // Waiting room with nobody around for this long
