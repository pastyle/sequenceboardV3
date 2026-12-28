import React from 'react';

const PATHS = {
    sound: 'M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
    muted: 'M4 9v6h4l5 4V5L8 9H4zM17 9.5l5 5M22 9.5l-5 5',
    fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    back: 'M19 12H5M11 6l-6 6 6 6',
    exit: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
    plus: 'M12 5v14M5 12h14',
    play: 'M7 4l13 8-13 8z',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    center: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14M12 2v5M12 17v5M2 12h5M17 12h5M12 11.6v.8',
    lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
};

export type IconName = keyof typeof PATHS;

export const Icon: React.FC<{ name: IconName; size?: number }> = ({ name, size = 25 }) => (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
        <path d={PATHS[name]} />
    </svg>
);
