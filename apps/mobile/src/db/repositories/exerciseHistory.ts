import { groupExerciseSessions, type ExerciseSession, type ExerciseSetRow, type TrackingType } from '@gym/shared';
import { db } from '../client';

/** The page of one exercise: its definition and every ticked set it ever had in a finished workout. */

export interface ExerciseInfo {
  id: string;
  name: string;
  primary_muscle: string;
  equipment: string;
  tracking_type: TrackingType;
  archived_at: number | null;
}

/** A live exercise (canonical, custom or archived), or null when it is unknown or deleted. Bind [id]. */
export const EXERCISE_SQL = `
  SELECT id, name, primary_muscle, equipment, tracking_type, archived_at
  FROM exercise_definitions WHERE id = ? AND deleted_at IS NULL`;

export const getExercise = async (id: string) => (await db.getFirstAsync<ExerciseInfo>(EXERCISE_SQL, [id])) ?? null;

/**
 * Ticked sets of one exercise in finished workouts, in workout order. Warm-ups are left to groupExerciseSessions,
 * so the maths of "what counts" lives in one place. Bind [exercise id].
 */
export const EXERCISE_SETS_SQL = `
  SELECT ws.id AS session_id, ws.title, ws.start_time,
         s.weight_kg, s.reps, s.set_type, s.duration_s, s.distance_m
  FROM sets s
  JOIN session_exercises se ON se.id = s.session_exercise_id
  JOIN workout_sessions ws ON ws.id = se.session_id
  WHERE se.exercise_id = ? AND s.is_completed = 1
    AND s.deleted_at IS NULL AND se.deleted_at IS NULL AND ws.deleted_at IS NULL AND ws.end_time IS NOT NULL
  ORDER BY ws.start_time, ws.id, se.order_index, s.order_index`;

/** Tables the two queries above read, for useLiveQuery. */
export const EXERCISE_TABLES = ['sets', 'session_exercises', 'workout_sessions', 'exercise_definitions'];

/** Past workouts of an exercise, newest first; empty when it is unknown or never done. */
export async function exerciseSessions(id: string): Promise<ExerciseSession[]> {
  const exercise = await getExercise(id);
  if (!exercise) return [];
  const rows = await db.getAllAsync<ExerciseSetRow>(EXERCISE_SETS_SQL, [id]);
  return groupExerciseSessions(rows, exercise.tracking_type);
}
