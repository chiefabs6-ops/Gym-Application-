/** Where things sit on the screen. Pure sums, so they can be tested without a phone. */
export interface Box { x: number; y: number; w: number; h: number }
export interface Area { width: number; top: number; bottom: number }

export const RATIO = 7 / 5;
/** Room under each card for "3 sets, 30 kg". */
export const CAPTION = 30;
const GAP = 10;
const SIDE = 16;

/** Biggest cards that fit: tries every number of columns. The last row is centred. */
export function dealt(count: number, area: Area): Box[] {
  const usable = area.width - SIDE * 2, height = area.bottom - area.top;
  let cols = 1, w = 0;
  for (let c = 1; c <= Math.min(5, count); c++) {
    const rows = Math.ceil(count / c);
    const fit = Math.min((usable - GAP * (c - 1)) / c, ((height - rows * CAPTION) / rows) / RATIO, 150);
    if (fit > w + 0.5) { w = fit; cols = c; }
  }
  w = Math.floor(w);
  const h = Math.floor(w * RATIO), rows = Math.ceil(count / cols), step = h + CAPTION;
  const startY = area.top + Math.max(0, (height - rows * step) / 2);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols), inRow = row === rows - 1 ? count - row * cols : cols;
    const left = (area.width - (inRow * w + (inRow - 1) * GAP)) / 2;
    return { x: left + (i - row * cols) * (w + GAP), y: startY + row * step, w, h };
  });
}

/** The small tray beside the chosen card. */
export function tray(i: number, count: number, width: number, top: number): Box {
  const room = width - 192 - 16, w = Math.min(26, (room - (count - 1) * 4) / count);
  return { x: 192 + i * (w + 4), y: top + 185, w, h: w * RATIO };
}

/** Where the chosen card lands. */
export const landed = (top: number): Box => ({ x: 16, y: top, w: 158, h: 158 * RATIO });
