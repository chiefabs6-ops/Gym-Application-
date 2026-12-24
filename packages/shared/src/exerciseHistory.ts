import {
  LOWER_IS_BETTER,
  RECORD_KINDS,
  setMetrics,
  type PRKind,
  type PersonalBests,
  type SetPerformance,
} from './pr';
import type { TrackingType } from './tracking';

/** The page of one exercise: its past workouts, records with their dates, and the chart. */
export interface ExerciseSetRow extends SetPerformance {
  session_id: string;
  title: string | null;
  start_time: number;
}

export interface ExerciseSession {
  session_id: string;
  title: string | null;
  start_time: number;
  /** Ticked working sets, in order. */
  sets: SetPerformance[];
  /** Best value per record in this workout. */
  bests: PersonalBests;
}

const beats = (kind: PRKind, value: number, best: number) =>
  LOWER_IS_BETTER.has(kind) ? value < best - 1e-6 : value > best + 1e-6;

/**
 * Groups set rows (sets in order) into workouts, newest first, without warm-ups. Sets that can't count for a record (a
 * run with only a time) are still in the list: the workout was done.
 */
export function groupExerciseSessions(rows: readonly ExerciseSetRow[], type: TrackingType): ExerciseSession[] {
  const byId = new Map<string, ExerciseSession>();
  for (const { session_id, title, start_time, ...set } of rows) {
    if (set.set_type === 'warmup') continue;
    const session = byId.get(session_id) ?? { session_id, title, start_time, sets: [], bests: {} };
    byId.set(session_id, session);
    session.sets.push(set);
    const metrics = setMetrics(set);
    for (const kind of RECORD_KINDS[type]) {
      const value = metrics[kind];
      const best = session.bests[kind] ?? null;
      if (value !== null && (best === null || beats(kind, value, best))) session.bests[kind] = value;
    }
  }
  return [...byId.values()].sort((a, b) => b.start_time - a.start_time);
}

export interface ExerciseRecord {
  kind: PRKind;
  value: number;
  /** When it was first reached. */
  start_time: number;
  session_id: string;
}

/** The best ever per record of the exercise's type, with the first workout that reached it. */
export function exerciseRecords(sessions: readonly ExerciseSession[], type: TrackingType): ExerciseRecord[] {
  const oldestFirst = [...sessions].sort((a, b) => a.start_time - b.start_time);
  return RECORD_KINDS[type].flatMap((kind) => {
    let record: ExerciseRecord | null = null;
    for (const s of oldestFirst) {
      const value = s.bests[kind] ?? null;
      if (value !== null && (record === null || beats(kind, value, record.value))) {
        record = { kind, value, start_time: s.start_time, session_id: s.session_id };
      }
    }
    return record ? [record] : [];
  });
}

/** Chart points of one record, oldest first, from `since` (null = all). */
export function exerciseSeries(sessions: readonly ExerciseSession[], kind: PRKind, since: number | null): { at: number; value: number }[] {
  return sessions
    .flatMap((s) => {
      const value = s.bests[kind] ?? null;
      return value !== null && (since === null || s.start_time >= since) ? [{ at: s.start_time, value }] : [];
    })
    .sort((a, b) => a.at - b.at);
}
