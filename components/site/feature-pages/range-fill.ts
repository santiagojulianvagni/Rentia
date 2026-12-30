import type { CSSProperties } from 'react';

// Pinta la barra deslizable hasta donde está el punto (la parte de color la dibuja app/landing-v2.css con --fill).
export const rangeFill = (value: number, min: number, max: number) => ({ '--fill': `${Math.min(100, Math.max(0, (value - min) / (max - min) * 100))}%` } as CSSProperties);
