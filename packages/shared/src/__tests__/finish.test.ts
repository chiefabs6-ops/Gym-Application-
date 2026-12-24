import { describe, expect, it } from 'vitest';
import { finishMode, suggestedEnd } from '../finish';

describe('finishing a workout', () => {
  it('offers to discard only when nothing is ticked', () => {
    expect(finishMode(0)).toBe('empty');
    expect(finishMode(1)).toBe('normal');
  });

  it('suggests the last tick as the end once it is an hour old', () => {
    const tick = new Date(2026, 11, 24, 18, 42).getTime();
    expect(suggestedEnd(tick, tick + 59 * 60_000)).toBeNull();
    expect(suggestedEnd(tick, tick + 60 * 60_000)).toBe(tick);
    expect(suggestedEnd(null, tick)).toBeNull();
  });
});
