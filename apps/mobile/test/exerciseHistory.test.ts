import { beforeEach, describe, expect, it } from 'vitest';
import { exerciseRecords, setMetrics } from '@gym/shared';
import { db } from '../src/db/client';
import { exerciseSessions, getExercise } from '../src/db/repositories/exerciseHistory';
import { addExerciseToSession, discardSession, removeSessionExercise, setCompleted, startSession, finishSession, updateSet } from '../src/db/repositories/workouts';
import { BENCH, SQUAT, freshApp, logWorkout } from './helpers';

beforeEach(async () => {
  await freshApp();
});

const setStart = (sessionId: string, t: number) =>
  db.runAsync('UPDATE workout_sessions SET start_time = ? WHERE id = ?', [t, sessionId]);

describe('getExercise', () => {
  it('finds canonical and archived exercises, and nothing for an unknown id', async () => {
    expect((await getExercise(BENCH))?.tracking_type).toBe('weight_reps');
    await db.runAsync('UPDATE exercise_definitions SET archived_at = 5 WHERE id = ?', [BENCH]);
    expect((await getExercise(BENCH))?.name).toBeTruthy();
    expect(await getExercise('nope')).toBeNull();
    await db.runAsync('UPDATE exercise_definitions SET deleted_at = 5 WHERE id = ?', [BENCH]);
    expect(await getExercise(BENCH)).toBeNull();
  });
});

describe('exerciseSessions', () => {
  it('is empty for an exercise that was never done', async () => {
    expect(await exerciseSessions(BENCH)).toEqual([]);
  });

  it('groups ticked sets per finished workout, newest first, sets in order', async () => {
    const a = await logWorkout(BENCH, [{ weight: 100, reps: 5 }, { weight: 110, reps: 3 }, { weight: 90, reps: 8 }]);
    const b = await logWorkout(BENCH, [{ weight: 105, reps: 5 }]);
    await setStart(a.sessionId, 1_000);
    await setStart(b.sessionId, 2_000);

    const sessions = await exerciseSessions(BENCH);
    expect(sessions.map((s) => s.session_id)).toEqual([b.sessionId, a.sessionId]);
    expect(sessions[1]!.sets.map((s) => [s.weight_kg, s.reps])).toEqual([
      [100, 5],
      [110, 3],
      [90, 8],
    ]);
    // Best values come from setMetrics().
    const m = setMetrics({ weight_kg: 90, reps: 8, set_type: 'working' });
    expect(sessions[1]!.bests.e1rm).toBeCloseTo(Math.max(100 * (1 + 5 / 30), 110 * (1 + 3 / 30), m.e1rm!));
    expect(sessions[1]!.bests.max_weight).toBe(110);
    expect(exerciseRecords(sessions, 'weight_reps').find((r) => r.kind === 'max_weight')).toMatchObject({
      value: 110,
      session_id: a.sessionId,
    });
  });

  it('leaves out warm-ups, unticked sets, other exercises and deleted sets', async () => {
    const w = await logWorkout(BENCH, [
      { weight: 40, reps: 10, type: 'warmup' },
      { weight: 100, reps: 5 },
      { weight: 120, reps: 5, done: false },
      { weight: 130, reps: 5 },
    ]);
    await logWorkout(SQUAT, [{ weight: 200, reps: 5 }]);
    await db.runAsync('UPDATE sets SET deleted_at = 5 WHERE id = ?', [w.setIds[3]!]);

    const sessions = await exerciseSessions(BENCH);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.sets.map((s) => s.weight_kg)).toEqual([100]);
  });

  it('leaves out an open workout, a deleted workout and a removed exercise', async () => {
    await logWorkout(BENCH, [{ weight: 100, reps: 5 }], { finish: false });
    const gone = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await discardSession(gone.sessionId);
    const removed = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await removeSessionExercise(removed.sessionExerciseId);
    expect(await exerciseSessions(BENCH)).toEqual([]);
  });

  it('follows an edit of a past workout', async () => {
    const w = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await updateSet(w.setIds[0]!, { weight_kg: 120 });
    expect((await exerciseSessions(BENCH))[0]!.bests.max_weight).toBe(120);
  });

  it('uses the exercise type for time-based exercises', async () => {
    const running = '00000000-0000-4000-8000-000000000024';
    const sessionId = await startSession({ title: 'Run' });
    await addExerciseToSession(sessionId, running);
    const set = await db.getFirstAsync<{ id: string }>('SELECT id FROM sets WHERE deleted_at IS NULL');
    await updateSet(set!.id, { distance_m: 5000, duration_s: 1500 });
    await setCompleted(set!.id, true);
    await finishSession(sessionId);
    const sessions = await exerciseSessions(running);
    expect(sessions[0]!.bests.max_distance).toBe(5000);
    expect(sessions[0]!.bests.best_pace).toBeCloseTo(300);
  });
});
