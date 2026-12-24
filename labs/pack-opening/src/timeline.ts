/**
 * The opening as sums of time, so skipping is just "jump to the end" and every step can be tested.
 * All functions run on the UI thread too.
 */
export const LIFT = 0.35;
export const AUTO_TEAR = 0.5;
/** From the last bit of the tear to every card face up, however many cards there are. */
export const REVEAL = 2.1;
const FLIP = 0.42;

export const clamp = (v: number, lo = 0, hi = 1) => {
  'worklet';
  return v < lo ? lo : v > hi ? hi : v;
};
export const mix = (a: number, b: number, k: number) => {
  'worklet';
  return a + (b - a) * k;
};
export const smooth = (k: number) => {
  'worklet';
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};

/** A spring let go at t = 0: goes from 0 to 1 and settles with a little bounce. */
export function spring(t: number, hz = 2.4, damping = 0.7): number {
  'worklet';
  if (t <= 0) return 0;
  const w = 2 * Math.PI * hz, d = w * Math.sqrt(1 - damping * damping), e = Math.exp(-damping * w * t);
  return 1 - e * (Math.cos(d * t) + ((damping * w) / d) * Math.sin(d * t));
}

export const dealAt = (i: number, n: number) => {
  'worklet';
  return 0.5 + i * Math.min(0.07, 0.42 / n);
};
export const flipAt = (i: number, n: number) => {
  'worklet';
  return 0.95 + i * Math.min(0.12, 0.7 / n);
};

export interface Pose { x: number; y: number; scale: number; turn: number; flip: number; lift: number }

/** Card `i` of `n` at `t` seconds: rises out of the pack, fans out, flies to its place and turns over. x and y are centres. */
export function cardPose(
  i: number, n: number, t: number,
  pack: { x: number; y: number; w: number },
  to: { x: number; y: number; w: number; h: number },
  faceUp: boolean,
): Pose {
  'worklet';
  const mid = i - (n - 1) / 2, spread = Math.min(1, 6 / n);
  const rise = spring(t - 0.02 - (n - 1 - i) * 0.012, 2.1, 0.74), fan = spring(t - 0.16, 2.3, 0.62), go = spring(t - dealAt(i, n), 2.5, 0.74);
  const big = (pack.w * 0.84) / to.w;
  const fx = pack.x + mid * 15 * spread * fan, fy = pack.y + mix(14, -44, rise) + Math.abs(mid) * 5 * spread * fan;
  const tx = to.x + to.w / 2, ty = to.y + to.h / 2;
  const flip = faceUp ? smooth((t - flipAt(i, n)) / FLIP) : 0;
  // A card in the air is a little closer to you.
  const air = Math.sin(Math.PI * clamp(go)) + Math.sin(Math.PI * flip);
  return {
    x: mix(fx, tx, go),
    y: mix(fy, ty, go) - Math.sin(Math.PI * clamp(go)) * 26,
    scale: mix(big, 1, go) * (1 + 0.07 * Math.sin(Math.PI * flip)),
    turn: mix((mid * 4.6 * spread * fan * Math.PI) / 180, 0, go),
    flip,
    lift: air,
  };
}

/** How far the tear is, from how far the finger has moved. */
export const tearFrom = (dx: number, packWidth: number) => {
  'worklet';
  return clamp(Math.abs(dx) / (packWidth * 0.82));
};
/** Past the middle, or a quick flick: it opens. Anything less closes again. */
export const tearCounts = (progress: number, speed: number) => {
  'worklet';
  return progress > 0.55 || (progress > 0.12 && Math.abs(speed) > 800);
};

export type Beat = { t: number; kind: 'burst' | 'deal' | 'flip'; i: number };
/** What to hear and feel, in order. */
export function beats(n: number): Beat[] {
  return [
    { t: 0.02, kind: 'burst' as const, i: 0 },
    ...Array.from({ length: n + 1 }, (_, i) => ({ t: dealAt(i, n + 1) + 0.12, kind: 'deal' as const, i })),
    ...Array.from({ length: n }, (_, i) => ({ t: flipAt(i, n + 1) + 0.2, kind: 'flip' as const, i })),
  ].sort((a, b) => a.t - b.t);
}

export interface Curl { x: number; y: number; angle: number }
/** The torn strip bends up and back from the tear, like paper. `d` is how far behind the tear this bit is. */
export function curl(d: number, radius: number, max: number): Curl {
  'worklet';
  if (d <= 0) return { x: d, y: 0, angle: 0 };
  const a = Math.min(d / radius, max), run = Math.max(0, d - radius * max);
  return { x: radius * Math.sin(a) + run * Math.cos(a), y: -(radius * (1 - Math.cos(a)) + run * Math.sin(a)), angle: a };
}
