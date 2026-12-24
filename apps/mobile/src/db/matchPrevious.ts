import type { SetType, TemplateSet, TrackingType } from '@gym/shared';

export interface PreviousSet {
  weight_kg: number | null;
  reps: number | null;
  duration_s: number | null;
  distance_m: number | null;
  set_type: SetType;
}

/**
 * Completed sets of the last time this exercise was done (at least one ticked set, workout finished), in set order.
 * An exercise that is in the workout twice (heavy, then back-off) is looked up by its place: the second one gets the
 * newest second one that was done, so a back-off set never starts with the heavy weight. Bind with previousSetsParams.
 */
export const PREVIOUS_SETS_SQL = `
  WITH slots AS (
    SELECT se.id, ws.start_time,
           ROW_NUMBER() OVER (PARTITION BY se.session_id ORDER BY se.order_index) - 1 AS n
    FROM session_exercises se
    JOIN workout_sessions ws ON ws.id = se.session_id
    WHERE se.exercise_id = ? AND se.session_id <> ?
      AND se.deleted_at IS NULL AND ws.deleted_at IS NULL AND ws.end_time IS NOT NULL
      AND (? IS NULL OR ws.template_id = ?)
      AND (? IS NULL OR ws.start_time < ?)
  )
  SELECT weight_kg, reps, duration_s, distance_m, set_type FROM sets
  WHERE session_exercise_id = (
      SELECT id FROM slots
      WHERE (? = 0 OR n = ?)
        AND EXISTS (SELECT 1 FROM sets d WHERE d.session_exercise_id = slots.id AND d.deleted_at IS NULL AND d.is_completed = 1)
      ORDER BY n = ? DESC, start_time DESC, n LIMIT 1)
    AND deleted_at IS NULL AND is_completed = 1
  ORDER BY order_index`;

export interface PreviousQuery {
  exerciseId: string;
  /** The workout being logged: never its own "last time". */
  excludeSessionId: string;
  /** Only workouts of this routine (null = any). */
  templateId?: string | null;
  /** Only workouts started before this time (null = no limit). */
  before?: number | null;
  /** Which one, when the exercise is in the workout more than once: 0 = the first. null = it's there once. */
  occurrence?: number | null;
  /** Nothing when that place was never done. Without it, the last time the exercise was done in any place. */
  strict?: boolean;
}
export const previousSetsParams = ({
  exerciseId,
  excludeSessionId,
  templateId = null,
  before = null,
  occurrence = null,
  strict = false,
}: PreviousQuery) => [
  exerciseId, excludeSessionId, templateId, templateId, before, before, strict && occurrence !== null ? 1 : 0, occurrence, occurrence,
];

/** How many earlier exercises in the list are the same one; null when it's in the list once (PreviousQuery.occurrence). */
export function occurrenceAt(exerciseIds: readonly string[], index: number): number | null {
  const same = exerciseIds.flatMap((id, i) => (id === exerciseIds[index] ? [i] : []));
  return same.length > 1 ? same.indexOf(index) : null;
}

/** The newest non-empty note on this exercise in a finished workout. Binds: exercise id, session to leave out. */
export const LAST_NOTE_SQL = `
  SELECT se.notes FROM session_exercises se
  JOIN workout_sessions ws ON ws.id = se.session_id
  WHERE se.exercise_id = ? AND se.session_id <> ? AND trim(COALESCE(se.notes, '')) <> ''
    AND se.deleted_at IS NULL AND ws.deleted_at IS NULL AND ws.end_time IS NOT NULL
  ORDER BY ws.start_time DESC LIMIT 1`;

/**
 * Pairs each set of the current exercise with last time's set of the same kind: warm-ups with last time's
 * warm-ups, drop sets with its drop sets, and the rest with the rest, all in order. Matching by raw position would
 * show a warm-up's or a drop set's numbers next to a working set when their count changed.
 */
export function matchPrevious<T extends { set_type: SetType }>(
  current: readonly { set_type: SetType }[],
  previous: readonly T[],
): (T | undefined)[] {
  const kindOf = (s: { set_type: SetType }) => (s.set_type === 'warmup' || s.set_type === 'drop' ? s.set_type : 'working');
  const left = { warmup: [] as T[], drop: [] as T[], working: [] as T[] };
  for (const p of previous) left[kindOf(p)].push(p);
  return current.map((s) => left[kindOf(s)].shift());
}

/**
 * A routine exercise's sets with last time's numbers in them. The routine keeps its number and kind of sets:
 *  - a working set beyond last time's gets the final working weight and the routine's reps; an extra warm-up or drop
 *    set keeps the routine's numbers;
 *  - a rep range (8–12) leaves reps empty, so the range shows as the target;
 *  - times and distances stay the routine's: one set cut short must not shorten every later countdown.
 */
export function fillFromLast(
  planned: readonly TemplateSet[],
  last: readonly PreviousSet[],
  { repRange, type }: { repRange: boolean; type: TrackingType },
): TemplateSet[] {
  const isWorking = (s: { set_type: SetType }) => s.set_type !== 'warmup' && s.set_type !== 'drop';
  const lastWorking = last.filter(isWorking).at(-1);
  // For bodyweight exercises "no weight" is a real answer (just bodyweight), not a gap to fill.
  const bodyweight = type === 'weighted_bodyweight' || type === 'assisted_bodyweight';
  const matches = matchPrevious(planned, last);
  return planned.map((s, i) => {
    const done = matches[i];
    const from = done ?? (isWorking(s) ? lastWorking : undefined);
    if (!from) return { ...s };
    return {
      ...s,
      weight_kg: bodyweight ? from.weight_kg : (from.weight_kg ?? s.weight_kg),
      reps: done && !(repRange && s.reps === null) ? (done.reps ?? s.reps) : s.reps,
      duration_s: s.duration_s ?? done?.duration_s ?? null,
      distance_m: s.distance_m ?? done?.distance_m ?? null,
    };
  });
}
