import type { UnitSystem } from './domain';
import { LOWER_IS_BETTER, setMetrics, type PRKind, type SetPerformance } from './pr';
import { formatWeight } from './settings';
import { distanceUnitLabel, formatDistanceNumber, formatDuration, formatPace, type TrackingType } from './tracking';

/** Finish screen: how each exercise went against last time. */
export interface Comparison {
  /** `other`: done before, but logged in a way that can't be compared (once with a weight, once without). */
  kind: 'up' | 'same' | 'down' | 'new' | 'other';
  /** What `delta` is measured in. */
  metric: PRKind;
  /** This time minus last time. For assistance and pace, less is better. 0 for 'same', 'new' and 'other'. */
  delta: number;
}

/** What is looked at first, then what decides when that is equal. */
const ORDER: Record<TrackingType, readonly [PRKind, PRKind?]> = {
  weight_reps: ['max_weight', 'max_reps'],
  reps_only: ['max_reps'],
  weighted_bodyweight: ['max_weight', 'max_reps'],
  assisted_bodyweight: ['min_assist', 'max_reps'],
  duration: ['max_duration'],
  distance_duration: ['max_distance', 'best_pace'],
};

/** When the main number was left empty both times: a run with only a time, a lift with only reps. */
const WITHOUT: Partial<Record<TrackingType, PRKind>> = { weight_reps: 'max_reps', distance_duration: 'max_duration' };

/** A difference smaller than this isn't shown as one: it would read "+0 km". */
const TOLERANCE: Record<PRKind, number> = {
  e1rm: 0.05,
  max_weight: 0.005,
  max_volume: 0.5,
  max_reps: 0.5,
  min_assist: 0.005,
  max_duration: 0.5,
  max_distance: 5,
  best_pace: 0.5,
};
const weightOf = (s: SetPerformance) => s.weight_kg ?? 0;
const gainOf = (kind: PRKind, now: number, before: number) => (LOWER_IS_BETTER.has(kind) ? before - now : now - before);

function bestOf(sets: readonly SetPerformance[], kind: PRKind, type: TrackingType): number | null {
  // Just bodyweight is 0 kg here (records skip it), so "+5 kg" after a set without weight is a real step up.
  const values =
    kind === 'max_weight' && type === 'weighted_bodyweight'
      ? sets.filter((s) => (s.reps ?? 0) > 0).map(weightOf)
      : sets.map((s) => setMetrics(s)[kind]).filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  return LOWER_IS_BETTER.has(kind) ? Math.min(...values) : Math.max(...values);
}

/**
 * Compares the best working sets: first the load (or distance), then the reps done at that load (or the pace).
 * A lighter weight still counts as up when its estimated 1-rep max is higher (more reps), and a shorter run when it
 * was faster.
 */
export function compareExercise(now: readonly SetPerformance[], before: readonly SetPerformance[], type: TrackingType): Comparison {
  const [first, second] = ORDER[type];
  const mine = now.filter((s) => s.set_type !== 'warmup');
  const old = before.filter((s) => s.set_type !== 'warmup');
  if (old.length === 0) return { kind: 'new', metric: first, delta: 0 };
  const a = bestOf(mine, first, type);
  const b = bestOf(old, first, type);
  if (a === null || b === null) {
    const metric = WITHOUT[type];
    const x = metric && a === b ? bestOf(mine, metric, type) : null;
    const y = metric && a === b ? bestOf(old, metric, type) : null;
    if (!metric || x === null || y === null) return { kind: 'other', metric: first, delta: 0 };
    const change = gainOf(metric, x, y);
    if (Math.abs(change) <= TOLERANCE[metric]) return { kind: 'same', metric, delta: 0 };
    return { kind: change > 0 ? 'up' : 'down', metric, delta: x - y };
  }

  const gain = gainOf(first, a, b);
  if (gain > TOLERANCE[first]) return { kind: 'up', metric: first, delta: a - b };

  if (gain >= -TOLERANCE[first]) {
    // Reps only count at the load that was equal; pace is compared over the whole workout.
    const at = (sets: readonly SetPerformance[], weight: number) =>
      second === 'max_reps' ? sets.filter((s) => Math.abs(weightOf(s) - weight) < 0.01) : sets;
    const x = second ? bestOf(at(mine, a), second, type) : null;
    const y = second ? bestOf(at(old, b), second, type) : null;
    if (!second || x === null || y === null || Math.abs(x - y) <= TOLERANCE[second]) return { kind: 'same', metric: first, delta: 0 };
    return { kind: gainOf(second, x, y) > 0 ? 'up' : 'down', metric: second, delta: x - y };
  }

  const other: PRKind | null = type === 'weight_reps' ? 'e1rm' : type === 'distance_duration' ? 'best_pace' : null;
  const x = other && bestOf(mine, other, type);
  const y = other && bestOf(old, other, type);
  if (other && x !== null && y !== null && gainOf(other, x, y) > TOLERANCE[other]) return { kind: 'up', metric: other, delta: x - y };
  return { kind: 'down', metric: first, delta: a - b };
}

/** "+1.25 kg", "+2 reps", "−5 kg help", "+0:15", "0:10 /km faster", "Same as last time", "First time". */
export function comparisonText(c: Comparison, unit: UnitSystem): string {
  if (c.kind === 'new') return 'First time';
  if (c.kind === 'other') return 'Can’t be compared';
  if (c.kind === 'same') return 'Same as last time';
  const sign = c.delta > 0 ? '+' : '−';
  const size = Math.abs(c.delta);
  switch (c.metric) {
    case 'e1rm':
      return `${sign}${formatWeight(size, unit)} est. 1RM`;
    case 'max_weight':
    case 'max_volume':
      return `${sign}${formatWeight(size, unit, { decimals: 2 })}`;
    case 'min_assist':
      return `${sign}${formatWeight(size, unit, { decimals: 2 })} help`;
    case 'max_reps':
      return `${sign}${size} rep${size === 1 ? '' : 's'}`;
    case 'max_duration':
      return `${sign}${formatDuration(size)}`;
    case 'max_distance':
      return `${sign}${formatDistanceNumber(size, unit)} ${distanceUnitLabel(unit)}`;
    case 'best_pace':
      return `${formatPace(size, unit)} ${c.delta < 0 ? 'faster' : 'slower'}`;
  }
}
