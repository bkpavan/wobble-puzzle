const L = [[4, 2, 2, 0, 0], [6, 2, 3, 0, 0], [9, 3, 3, 0, 0], [12, 3, 4, 0, 0], [16, 4, 4, 0, 0], [24, 4, 6, 1, 0], [35, 5, 7, 1, 0], [48, 6, 8, 0, 0], [70, 7, 10, 0, 1], [100, 10, 10, 0, 1]];
export const LADDER = L.map(([pieces, cols, rows, hint, expert], i) => ({ step: i + 1, pieces, cols, rows, shape: 'jigsaw', ghost: 0, outline: false, hint: !!hint, snap: 0.4, expert: !!expert }));
export function getStep(n) { return LADDER[Math.min(10, Math.max(1, n | 0)) - 1]; }
