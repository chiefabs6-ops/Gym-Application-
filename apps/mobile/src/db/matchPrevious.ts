import type { SetType } from '@gym/shared';

/**
 * Pairs each set of the current exercise with last time's set of the same kind: warm-ups with
 * last time's warm-ups, other sets with last time's other sets, both in order. Matching by raw
 * position would show a warm-up's numbers next to a working set when the warm-up count changed.
 */
export function matchPrevious<T extends { set_type: SetType }>(
  current: readonly { set_type: SetType }[],
  previous: readonly T[],
): (T | undefined)[] {
  const warm = previous.filter((p) => p.set_type === 'warmup');
  const work = previous.filter((p) => p.set_type !== 'warmup');
  let w = 0;
  let k = 0;
  return current.map((s) => (s.set_type === 'warmup' ? warm[w++] : work[k++]));
}
