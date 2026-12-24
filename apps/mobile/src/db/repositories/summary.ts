import { PR_KINDS, compareExercise, volumeTypeSql, type Comparison, type PRKind, type TrackingType } from '@gym/shared';
import { db } from '../client';
import { occurrenceAt, type PreviousSet } from '../matchPrevious';
import { getSessionPRs } from '../../services/prEngine';
import { getSettings } from '../../state/settingsStore';
import { lastSets } from './workouts';

/** What the finish screen shows about a workout that was just saved. */
export interface WorkoutSummary {
  title: string | null;
  start_time: number;
  end_time: number;
  /** Ticked sets, and kg × reps of the working sets. */
  sets: number;
  volume_kg: number;
  /** Exercises that broke a record, with which ones. */
  prs: { id: string; exercise: string; kinds: PRKind[] }[];
  /** Every exercise that was done, against the last workout before this one that had it. */
  changes: { id: string; exercise: string; result: Comparison }[];
  /** Compared only with earlier workouts of the same routine (Settings → "Previous values from"), like PREVIOUS is. */
  sameRoutine: boolean;
}

export async function sessionSummary(sessionId: string): Promise<WorkoutSummary | null> {
  const found = await db.getFirstAsync<Pick<WorkoutSummary, 'title' | 'start_time' | 'end_time'> & { template_id: string | null }>(
    'SELECT title, start_time, end_time, template_id FROM workout_sessions WHERE id = ? AND deleted_at IS NULL AND end_time IS NOT NULL',
    [sessionId],
  );
  if (!found) return null;
  const { template_id, ...session } = found;
  const sameRoutine = template_id !== null && getSettings().previous_source === 'same_routine';
  const exercises = await db.getAllAsync<{ id: string; exercise_id: string; name: string; tracking_type: TrackingType }>(
    `SELECT se.id, se.exercise_id, e.name, e.tracking_type FROM session_exercises se
     JOIN exercise_definitions e ON e.id = se.exercise_id
     WHERE se.session_id = ? AND se.deleted_at IS NULL ORDER BY se.order_index`,
    [sessionId],
  );
  const sets = await db.getAllAsync<PreviousSet & { id: string; se: string; volume: number }>(
    `SELECT s.id, s.session_exercise_id AS se, s.weight_kg, s.reps, s.duration_s, s.distance_m, s.set_type,
            CASE WHEN s.set_type <> 'warmup' AND ${volumeTypeSql('e')} THEN COALESCE(s.weight_kg * s.reps, 0) ELSE 0 END AS volume
     FROM sets s
     JOIN session_exercises se ON se.id = s.session_exercise_id
     JOIN exercise_definitions e ON e.id = se.exercise_id
     WHERE se.session_id = ? AND s.is_completed = 1 AND s.deleted_at IS NULL AND se.deleted_at IS NULL ORDER BY s.order_index`,
    [sessionId],
  );
  const broken = await getSessionPRs(sessionId);
  const ids = exercises.map((e) => e.exercise_id);

  const prs: WorkoutSummary['prs'] = [];
  const changes: WorkoutSummary['changes'] = [];
  for (const [i, e] of exercises.entries()) {
    const done = sets.filter((s) => s.se === e.id);
    if (!done.some((s) => s.set_type !== 'warmup')) continue;
    const kinds = new Set(done.flatMap((s) => broken[s.id] ?? []));
    if (kinds.size > 0) prs.push({ id: e.id, exercise: e.name, kinds: PR_KINDS.filter((k) => kinds.has(k)) });
    // `strict`: a second place for an exercise that was only ever done once is a first time, not "less than last time".
    const before = await lastSets({
      exerciseId: e.exercise_id,
      excludeSessionId: sessionId,
      templateId: sameRoutine ? template_id : null,
      before: session.start_time,
      occurrence: occurrenceAt(ids, i),
      strict: true,
    });
    changes.push({ id: e.id, exercise: e.name, result: compareExercise(done, before, e.tracking_type) });
  }
  return { ...session, sets: sets.length, volume_kg: sets.reduce((sum, s) => sum + s.volume, 0), prs, changes, sameRoutine };
}
