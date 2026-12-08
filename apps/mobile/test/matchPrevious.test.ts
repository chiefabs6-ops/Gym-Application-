import { describe, expect, it } from 'vitest';
import { matchPrevious } from '../src/db/matchPrevious';

const p = (set_type: 'warmup' | 'working' | 'drop' | 'failure', weight_kg: number) => ({ set_type, weight_kg });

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

  it('treats drop and failure sets as non-warm-up sets', () => {
    const previous = [p('working', 100), p('drop', 80)];
    const current = [{ set_type: 'working' as const }, { set_type: 'failure' as const }];
    expect(matchPrevious(current, previous).map((x) => x?.weight_kg)).toEqual([100, 80]);
  });
});
