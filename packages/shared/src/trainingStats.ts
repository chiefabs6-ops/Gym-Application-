import { MUSCLE_GROUPS, type MuscleGroup } from './domain';
import { addDaysToKey, toLocalDateKey, weekStartKey } from './nutrition';

/** History → Stats maths: Monday-based local weeks (the same weeks the workout list groups by). */

export interface WeekTraining {
  /** Monday, 'YYYY-MM-DD'. */
  week_start: string;
  volume_kg: number;
  workouts: number;
}

/** `weeks` complete weeks plus the current one, oldest first. Sessions outside the window are ignored. */
export function weeklyTraining(
  sessions: readonly { start_time: number; volume_kg: number }[],
  todayKey: string,
  weeks: number,
): WeekTraining[] {
  const current = weekStartKey(todayKey);
  const out: WeekTraining[] = Array.from({ length: weeks + 1 }, (_, i) => ({
    week_start: addDaysToKey(current, -7 * (weeks - i)),
    volume_kg: 0,
    workouts: 0,
  }));
  const byStart = new Map(out.map((w) => [w.week_start, w]));
  for (const s of sessions) {
    const week = byStart.get(weekStartKey(toLocalDateKey(new Date(s.start_time))));
    if (!week) continue;
    week.volume_kg += s.volume_kg;
    week.workouts += 1;
  }
  return out;
}

/** Weekly working sets per main muscle: the least that still trains it. */
export const MUSCLE_SETS_MIN = 4;
/** From about here on, sets build muscle well. */
export const MUSCLE_SETS_BUILD = 10;

/**
 * Working sets per main muscle for `weeks` complete weeks plus the current one, oldest first. Cardio is counted in
 * minutes instead of sets. Every muscle group is in the result, also at 0.
 */
export function muscleWeeks(
  rows: readonly { start_time: number; muscle: MuscleGroup; sets: number; seconds: number }[],
  todayKey: string,
  weeks: number,
): Record<MuscleGroup, number[]> {
  const current = weekStartKey(todayKey);
  const at = new Map(Array.from({ length: weeks + 1 }, (_, i) => [addDaysToKey(current, -7 * (weeks - i)), i]));
  const out = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, Array.from({ length: weeks + 1 }, () => 0)])) as Record<
    MuscleGroup,
    number[]
  >;
  for (const r of rows) {
    const i = at.get(weekStartKey(toLocalDateKey(new Date(r.start_time))));
    if (i !== undefined) out[r.muscle][i]! += r.muscle === 'cardio' ? r.seconds / 60 : r.sets;
  }
  return out;
}

/**
 * Index (0 = oldest) of the first of the last `weeks` full weeks that began on or after `firstDay`; `weeks` when none
 * did. Averages start there, so weeks before someone's first workout don't pull them down.
 */
export function firstFullWeek(firstDay: string, todayKey: string, weeks: number): number {
  const current = weekStartKey(todayKey);
  for (let i = 0; i < weeks; i++) if (addDaysToKey(current, -7 * (weeks - i)) >= firstDay) return i;
  return weeks;
}

/** Whole-percent change from `base`; null when there is nothing to compare with. */
export function percentChange(value: number, base: number): number | null {
  return base > 0 ? Math.round((value / base - 1) * 100) : null;
}
