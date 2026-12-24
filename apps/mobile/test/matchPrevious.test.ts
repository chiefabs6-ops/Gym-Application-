import { describe, expect, it } from 'vitest';
import type { TemplateSet } from '@gym/shared';
import { fillFromLast, matchPrevious, type PreviousSet } from '../src/db/matchPrevious';

const p = (set_type: 'warmup' | 'working' | 'drop' | 'failure', weight_kg: number) => ({ set_type, weight_kg });

describe('fillFromLast', () => {
  const plan = (set_type: TemplateSet['set_type'], weight_kg: number | null, reps: number | null, duration_s: number | null = null): TemplateSet => ({ set_type, weight_kg, reps, duration_s, distance_m: null });
  const did = (set_type: PreviousSet['set_type'], weight_kg: number | null, reps: number | null, duration_s: number | null = null): PreviousSet => ({ set_type, weight_kg, reps, duration_s, distance_m: null });
  const lift = { repRange: false, type: 'weight_reps' } as const;
  const numbers = (sets: TemplateSet[]) => sets.map((s) => [s.weight_kg, s.reps]);

  it('uses last time’s weight and reps instead of the routine’s', () => {
    expect(numbers(fillFromLast([plan('working', 60, 8)], [did('working', 62.5, 10)], lift))).toEqual([[62.5, 10]]);
  });

  it('gives sets beyond last time the final working weight and the routine’s reps', () => {
    const sets = fillFromLast(Array.from({ length: 4 }, () => plan('working', 60, 8)), [did('warmup', 40, 10), did('working', 60, 10), did('working', 62.5, 9)], lift);
    expect(numbers(sets)).toEqual([[60, 10], [62.5, 9], [62.5, 8], [62.5, 8]]);
  });

  it('matches warm-ups with warm-ups and never puts a working weight on an extra one', () => {
    const sets = fillFromLast([plan('warmup', 40, 10), plan('warmup', 50, 5), plan('working', 80, 5)], [did('warmup', 45, 10), did('working', 85, 5)], lift);
    expect(numbers(sets)).toEqual([[45, 10], [50, 5], [85, 5]]);
  });

  it('never mixes up drop sets and working sets', () => {
    const wwwd = [plan('working', 100, 8), plan('working', 100, 8), plan('working', 100, 8), plan('drop', 60, 12)];
    // The drop was skipped last time: it keeps the routine's own numbers.
    expect(numbers(fillFromLast(wwwd, [did('working', 105, 8), did('working', 105, 7), did('working', 105, 6)], lift))).toEqual([[105, 8], [105, 7], [105, 6], [60, 12]]);
    // One working set fewer last time: the third gets the working weight, not the drop's.
    expect(numbers(fillFromLast(wwwd, [did('working', 105, 8), did('working', 105, 7), did('drop', 65, 12)], lift))).toEqual([[105, 8], [105, 7], [105, 8], [65, 12]]);
  });

  it('leaves reps empty for a rep range, so the range shows', () => {
    expect(numbers(fillFromLast([plan('working', 60, null)], [did('working', 62.5, 11)], { ...lift, repRange: true }))).toEqual([[62.5, null]]);
  });

  it('keeps the routine’s time after a set that was cut short', () => {
    const [set] = fillFromLast([plan('working', null, null, 60)], [did('working', null, null, 35)], { repRange: false, type: 'duration' });
    expect(set!.duration_s).toBe(60);
    const [open] = fillFromLast([plan('working', null, null)], [did('working', null, null, 35)], { repRange: false, type: 'duration' });
    expect(open!.duration_s).toBe(35);
  });

  it('reads no weight on a bodyweight exercise as just bodyweight', () => {
    expect(numbers(fillFromLast([plan('working', 10, 5)], [did('working', null, 8)], { repRange: false, type: 'weighted_bodyweight' }))).toEqual([[null, 8]]);
    expect(numbers(fillFromLast([plan('working', 60, 5)], [did('working', null, 8)], lift))).toEqual([[60, 8]]);
  });

  it('keeps the routine’s numbers the first time', () => {
    expect(numbers(fillFromLast([plan('working', 60, 8)], [], lift))).toEqual([[60, 8]]);
  });
});

describe('matchPrevious', () => {
  it('matches working sets by working number when warm-ups were added', () => {
    const previous = [p('working', 100), p('working', 105)];
    const current = [{ set_type: 'warmup' as const }, { set_type: 'warmup' as const }, { set_type: 'working' as const }, { set_type: 'working' as const }];
    expect(matchPrevious(current, previous).map((x) => x?.weight_kg)).toEqual([undefined, undefined, 100, 105]);
  });

  it('matches warm-ups with last time’s warm-ups', () => {
    const previous = [p('warmup', 40), p('warmup', 60), p('working', 100)];
    const current = [{ set_type: 'warmup' as const }, { set_type: 'working' as const }, { set_type: 'working' as const }];
    expect(matchPrevious(current, previous).map((x) => x?.weight_kg)).toEqual([40, 100, undefined]);
  });

  it('matches drop sets with drop sets, and failure sets like working sets', () => {
    const previous = [p('working', 100), p('failure', 95), p('drop', 80)];
    const current = [{ set_type: 'working' as const }, { set_type: 'drop' as const }, { set_type: 'working' as const }, { set_type: 'working' as const }];
    expect(matchPrevious(current, previous).map((x) => x?.weight_kg)).toEqual([100, 80, 95, undefined]);
  });
});
