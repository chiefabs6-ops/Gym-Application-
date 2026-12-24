import { describe, expect, it } from 'vitest';
import { CAPTION, dealt, landed, RATIO, tray } from '../src/layout';
import { AUTO_TEAR, beats, cardPose, curl, dealAt, flipAt, LIFT, REVEAL, spring, tearCounts, tearFrom } from '../src/timeline';
import { PACKS, withCount } from '../src/sample';
import { AT, next, type Event, type Phase } from '../src/steps';

const area = { width: 411, top: 130, bottom: 740 };
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('where the cards land', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 9, 10, 13])('%i cards fit without touching', (n) => {
    for (const a of [area, { width: 360, top: 120, bottom: 600 }]) {
      const boxes = dealt(n, a);
      expect(boxes).toHaveLength(n);
      for (const b of boxes) {
        expect(b.x).toBeGreaterThanOrEqual(8);
        expect(b.x + b.w).toBeLessThanOrEqual(a.width - 8);
        expect(b.y).toBeGreaterThanOrEqual(a.top);
        expect(b.y + b.h + CAPTION).toBeLessThanOrEqual(a.bottom + 1);
        expect(b.h / b.w).toBeCloseTo(RATIO, 1);
        expect(b.w).toBeGreaterThanOrEqual(64);
      }
      boxes.forEach((b, i) => boxes.slice(i + 1).forEach((c) => expect(overlap(b, c)).toBe(false)));
    }
  });
  it('keeps the tray beside the chosen card and on screen', () => {
    const last = tray(12, 13, 360, 100);
    expect(last.x + last.w).toBeLessThanOrEqual(360);
    expect(tray(0, 6, 411, 100).x).toBeGreaterThan(landed(100).x + landed(100).w);
  });
});

describe('timing', () => {
  it('takes 3 seconds at most with a tap', () => expect(LIFT + AUTO_TEAR + REVEAL).toBeLessThanOrEqual(3));
  it.each([2, 6, 13])('has every one of %i cards in place and face up at the end', (n) => {
    const to = dealt(n, area);
    to.forEach((b, i) => {
      const p = cardPose(i, n, REVEAL, { x: 205, y: 360, w: 270 }, b, true);
      expect(p.flip).toBe(1);
      expect(Math.abs(p.x - (b.x + b.w / 2))).toBeLessThan(1);
      expect(Math.abs(p.y - (b.y + b.h / 2))).toBeLessThan(1);
      expect(p.scale).toBeCloseTo(1, 2);
      expect(Math.abs(p.turn)).toBeLessThan(0.01);
    });
  });
  it('starts with every card inside the pack', () => {
    const p = cardPose(0, 6, 0, { x: 205, y: 360, w: 270 }, dealt(6, area)[0]!, true);
    expect(p.x).toBe(205);
    expect(p.flip).toBe(0);
  });
  it('keeps the surprise card face down', () => expect(cardPose(5, 6, REVEAL, { x: 205, y: 360, w: 270 }, dealt(6, area)[5]!, false).flip).toBe(0));
  it('deals before it turns, in order', () => {
    for (let i = 0; i < 12; i++) expect(flipAt(i, 13)).toBeGreaterThan(dealAt(i, 13));
    const b = beats(12);
    expect(b.map((x) => x.t)).toEqual([...b.map((x) => x.t)].sort((x, y) => x - y));
    expect(b.at(-1)!.t).toBeLessThan(REVEAL);
    expect(b.filter((x) => x.kind === 'flip')).toHaveLength(12);
  });
  it('springs settle on 1', () => expect(spring(2)).toBeCloseTo(1, 3));
});

describe('the tear', () => {
  it('follows the finger both ways', () => {
    expect(tearFrom(100, 250)).toBe(tearFrom(-100, 250));
    expect(tearFrom(0, 250)).toBe(0);
    expect(tearFrom(9999, 250)).toBe(1);
  });
  it('opens past the middle or with a flick, else closes', () => {
    expect(tearCounts(0.6, 0)).toBe(true);
    expect(tearCounts(0.3, 0)).toBe(false);
    expect(tearCounts(0.3, -1200)).toBe(true);
    expect(tearCounts(0.05, 4000)).toBe(false);
  });
  it('bends the strip up without a jump', () => {
    let last = curl(0, 70, 1.2);
    for (let d = 1; d < 260; d++) {
      const c = curl(d, 70, 1.2);
      expect(Math.hypot(c.x - last.x, c.y - last.y)).toBeCloseTo(1, 1);
      expect(c.y).toBeLessThanOrEqual(0);
      last = c;
    }
  });
});

describe('sample packs', () => {
  it.each([1, 3, 9, 12])('can hold %i cards, all different', (n) => {
    const cards = withCount(PACKS[0]!, n).cards;
    expect(cards).toHaveLength(n);
    expect(new Set(cards.map((c) => c.file)).size).toBe(n);
  });
});

describe('steps', () => {
  const run = (from: Phase, ...events: Event[]) => events.reduce<Phase>((p, e) => next(p, e) ?? p, from);
  it('goes from launch to the workout and back', () => {
    expect(run('warm', 'ready', 'lift', 'tear', 'dealt', 'start')).toBe('workout');
    expect(run('workout', 'close', 'closed')).toBe('table');
  });
  it('ignores cards that are dealt after Back', () => {
    expect(run('open', 'close', 'dealt')).toBe('closing');
    expect(run('open', 'close', 'dealt', 'closed')).toBe('table');
    expect(run('open', 'close', 'closed', 'dealt')).toBe('table');
  });
  it('ignores a tear that ends after Back, and cards dealt after the start', () => {
    expect(run('lifted', 'close', 'tear')).toBe('table');
    expect(run('dealt', 'start', 'dealt')).toBe('workout');
    expect(run('open', 'start', 'dealt', 'tear')).toBe('workout');
  });
  it('cannot be touched while it warms up or closes', () => {
    for (const p of ['warm', 'closing'] as const) {
      expect(AT[p]).toBeLessThan(0);
      for (const e of ['lift', 'lay', 'tear', 'start', 'dealt', 'close'] as const) expect(next(p, e)).toBeNull();
    }
  });
  it('never warms up over an open pack', () => {
    for (const p of ['lifted', 'open', 'dealt', 'workout', 'closing'] as const) expect(next(p, 'warm')).toBeNull();
  });
  it('can always get back to the table', () => {
    for (const p of Object.keys(AT) as Phase[]) expect(run(p, 'close', 'closed', 'ready')).toBe('table');
  });
  it('lifts once, however often you tap', () => expect(run('table', 'lift', 'lift', 'lift')).toBe('lifted'));
});
