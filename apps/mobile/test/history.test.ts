import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/client';
import { templateExerciseSchema } from '@gym/shared';
import { LAST_NOTE_SQL } from '../src/db/matchPrevious';
import { lastPlanDayId } from '../src/db/repositories/plan';
import { createTemplate } from '../src/db/repositories/templates';
import * as workouts from '../src/db/repositories/workouts';
import { getSessionPRs } from '../src/services/prEngine';
import { BENCH, SQUAT, freshApp, logWorkout } from './helpers';

beforeEach(async () => {
  await freshApp();
});

/** Session start times are Date.now(); tests log several in the same ms, so space them out explicitly. */
const setStart = (sessionId: string, t: number) =>
  db.runAsync('UPDATE workout_sessions SET start_time = ? WHERE id = ?', [t, sessionId]);

describe('History detail: PRs per past session', () => {
  it('badges a set that beat everything logged before that workout', async () => {
    const a = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    const b = await logWorkout(BENCH, [{ weight: 105, reps: 5 }, { weight: 60, reps: 5 }]);
    await setStart(a.sessionId, 1_000);
    await setStart(b.sessionId, 2_000);

    expect(await getSessionPRs(a.sessionId)).toEqual({}); // first ever session: no badge
    expect(await getSessionPRs(b.sessionId)).toEqual({ [b.setIds[0]!]: ['e1rm', 'max_weight', 'max_volume'] });
  });

  it('ignores later workouts, so an old PR stays a PR', async () => {
    const a = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    const b = await logWorkout(BENCH, [{ weight: 110, reps: 5 }]);
    const c = await logWorkout(BENCH, [{ weight: 120, reps: 5 }]);
    await setStart(a.sessionId, 1_000);
    await setStart(b.sessionId, 2_000);
    await setStart(c.sessionId, 3_000);
    expect(Object.keys(await getSessionPRs(b.sessionId))).toEqual([b.setIds[0]]);
  });

  it('recomputes after editing a past set or deleting an earlier workout', async () => {
    const a = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    const b = await logWorkout(BENCH, [{ weight: 95, reps: 5 }]);
    await setStart(a.sessionId, 1_000);
    await setStart(b.sessionId, 2_000);
    expect(await getSessionPRs(b.sessionId)).toEqual({});

    await workouts.updateSet(b.setIds[0]!, { weight_kg: 102.5 }); // fix a typo in the old log
    expect(await getSessionPRs(b.sessionId)).toEqual({ [b.setIds[0]!]: ['e1rm', 'max_weight', 'max_volume'] });

    const c = await logWorkout(BENCH, [{ weight: 50, reps: 5 }]);
    await setStart(c.sessionId, 500); // oldest workout
    await workouts.discardSession(a.sessionId);
    expect(Object.keys(await getSessionPRs(b.sessionId))).toEqual([b.setIds[0]]); // still beats c
  });

  it('within one workout only earlier-ticked sets count; warm-ups, unticked and other lifts never', async () => {
    const a = await logWorkout(BENCH, [{ weight: 80, reps: 5 }]);
    await logWorkout(SQUAT, [{ weight: 200, reps: 5 }]);
    const b = await logWorkout(BENCH, [
      { weight: 90, reps: 5 },
      { weight: 90, reps: 5 }, // tie with set 1: not a PR
      { weight: 150, reps: 5, type: 'warmup' },
      { weight: 150, reps: 5, done: false },
    ]);
    await setStart(a.sessionId, 1_000);
    await setStart(b.sessionId, 3_000);
    expect(await getSessionPRs(b.sessionId)).toEqual({ [b.setIds[0]!]: ['e1rm', 'max_weight', 'max_volume'] });
  });
});

describe('History detail: edit and repeat', () => {
  it('edits title, notes, RPE and duration through mutate.ts', async () => {
    const { sessionId } = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await setStart(sessionId, 1_000_000);
    await workouts.updateSessionDetails(sessionId, {
      title: '  Push day ',
      notes: '   ',
      rpe: 8,
      end_time: 1_000_000 + 45 * 60_000,
    });
    const s = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM workout_sessions WHERE id = ?', [sessionId]);
    expect(s).toMatchObject({ title: 'Push day', notes: null, rpe: 8, start_time: 1_000_000, end_time: 1_000_000 + 2_700_000 });
  });

  it('repeat copies exercises and done sets as a new open session', async () => {
    const src = await logWorkout(BENCH, [
      { weight: 40, reps: 10, type: 'warmup' },
      { weight: 100, reps: 5 },
      { weight: 100, reps: 4, done: false }, // skipped: not copied
    ]);
    await workouts.updateSessionExerciseNotes(src.sessionExerciseId, 'Seat 4');

    const id = await workouts.startSession({ repeatOf: src.sessionId });
    expect(id).not.toBe(src.sessionId);
    const session = await db.getFirstAsync<{ title: string; end_time: number | null }>(
      'SELECT title, end_time FROM workout_sessions WHERE id = ?',
      [id],
    );
    expect(session).toEqual({ title: 'Test', end_time: null });

    const sets = await db.getAllAsync<Record<string, unknown>>(
      `SELECT s.set_type, s.weight_kg, s.reps, s.is_completed, se.exercise_id, se.notes FROM sets s
       JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ? ORDER BY s.order_index`,
      [id],
    );
    expect(sets).toEqual([
      { set_type: 'warmup', weight_kg: 40, reps: 10, is_completed: 0, exercise_id: BENCH, notes: null },
      { set_type: 'working', weight_kg: 100, reps: 5, is_completed: 0, exercise_id: BENCH, notes: null },
    ]);
  });

  it('repeating a workout with nothing ticked keeps the planned sets', async () => {
    const src = await logWorkout(SQUAT, [{ weight: 140, reps: 3, done: false }]);
    const id = await workouts.startSession({ repeatOf: src.sessionId });
    const sets = await db.getAllAsync<{ weight_kg: number; reps: number }>(
      `SELECT s.weight_kg, s.reps FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
       WHERE se.session_id = ?`,
      [id],
    );
    expect(sets).toEqual([{ weight_kg: 140, reps: 3 }]);
  });
});

describe('in-session editing (2.6)', () => {
  const order = (sessionId: string) =>
    db.getAllAsync<{ exercise_id: string; g: string | null }>(
      `SELECT exercise_id, superset_group AS g FROM session_exercises
       WHERE session_id = ? AND deleted_at IS NULL ORDER BY order_index`,
      [sessionId],
    );
  const ROW = '00000000-0000-4000-8000-000000000006';

  it('moves exercises up and down, dissolving a superset it leaves', async () => {
    const sessionId = await workouts.startSession();
    for (const ex of [BENCH, SQUAT, ROW]) await workouts.addExerciseToSession(sessionId, ex);
    await workouts.setSessionSupersets(sessionId, ['a', 'a', null]);

    await workouts.moveSessionExercise(sessionId, 2, -1); // Row moves between Bench and Squat
    expect(await order(sessionId)).toEqual([
      { exercise_id: BENCH, g: null },
      { exercise_id: ROW, g: null },
      { exercise_id: SQUAT, g: null },
    ]);
    await workouts.moveSessionExercise(sessionId, 0, -1); // already first: no-op
    expect((await order(sessionId))[0]!.exercise_id).toBe(BENCH);
  });

  it('drags an exercise to any place, keeping a superset it stays inside', async () => {
    const sessionId = await workouts.startSession();
    for (const ex of [BENCH, SQUAT, ROW]) await workouts.addExerciseToSession(sessionId, ex);
    await workouts.setSessionSupersets(sessionId, [null, 'a', 'a']);

    await workouts.reorderSessionExercise(sessionId, 0, 2); // Bench to the end: Squat + Row stay linked
    expect(await order(sessionId)).toEqual([
      { exercise_id: SQUAT, g: 'a' },
      { exercise_id: ROW, g: 'a' },
      { exercise_id: BENCH, g: null },
    ]);
    await workouts.reorderSessionExercise(sessionId, 2, 1); // Bench between them: the superset dissolves
    expect((await order(sessionId)).map((r) => r.g)).toEqual([null, null, null]);
    await workouts.reorderSessionExercise(sessionId, 1, 1); // same place: no-op
    expect((await order(sessionId))[1]!.exercise_id).toBe(BENCH);
  });

  it('replaces an exercise but keeps its sets', async () => {
    const { sessionExerciseId, setIds } = await logWorkout(BENCH, [{ weight: 60, reps: 10 }], { finish: false });
    await workouts.replaceSessionExercise(sessionExerciseId, SQUAT);
    const row = await db.getFirstAsync<{ exercise_id: string; n: number }>(
      `SELECT se.exercise_id, (SELECT COUNT(*) FROM sets WHERE session_exercise_id = se.id AND deleted_at IS NULL) AS n
       FROM session_exercises se WHERE se.id = ?`,
      [sessionExerciseId],
    );
    expect(row).toEqual({ exercise_id: SQUAT, n: setIds.length });
  });

  it('saves and clears per-set notes', async () => {
    const { setIds } = await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    await workouts.updateSetNotes(setIds[0]!, '  paused reps ');
    expect((await db.getFirstAsync<{ notes: string }>('SELECT notes FROM sets WHERE id = ?', [setIds[0]!]))!.notes).toBe('paused reps');
    await workouts.updateSetNotes(setIds[0]!, '   ');
    expect((await db.getFirstAsync<{ notes: string | null }>('SELECT notes FROM sets WHERE id = ?', [setIds[0]!]))!.notes).toBeNull();
  });
});

describe('warm-up insertion (2.10)', () => {
  it('puts warm-ups first, replaces unticked ones, keeps ticked ones', async () => {
    const { sessionExerciseId } = await logWorkout(
      BENCH,
      [
        { weight: 30, reps: 10, type: 'warmup', done: false },
        { weight: 100, reps: 5, done: false },
      ],
      { finish: false },
    );
    await workouts.insertWarmupSets(sessionExerciseId, [
      { weight_kg: 40, reps: 8 },
      { weight_kg: 60, reps: 5 },
    ]);
    const sets = await db.getAllAsync<{ set_type: string; weight_kg: number; order_index: number }>(
      'SELECT set_type, weight_kg, order_index FROM sets WHERE session_exercise_id = ? AND deleted_at IS NULL ORDER BY order_index',
      [sessionExerciseId],
    );
    expect(sets).toEqual([
      { set_type: 'warmup', weight_kg: 40, order_index: 0 },
      { set_type: 'warmup', weight_kg: 60, order_index: 1 },
      { set_type: 'working', weight_kg: 100, order_index: 2 },
    ]);
  });
});

describe('exercise notes come back', () => {
  const lastNote = async (session = '') => (await db.getFirstAsync<{ notes: string }>(LAST_NOTE_SQL, [BENCH, session]))?.notes ?? null;

  it('finds the newest note that says something, in a finished workout', async () => {
    const a = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    const b = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    const c = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    for (const [w, t] of [[a, 1_000], [b, 2_000], [c, 3_000]] as const) await setStart(w.sessionId, t);
    await workouts.updateSessionExerciseNotes(a.sessionExerciseId, 'wide grip');
    await workouts.updateSessionExerciseNotes(b.sessionExerciseId, 'seat 4');
    await workouts.updateSessionExerciseNotes(c.sessionExerciseId, '  ');
    expect(await lastNote()).toBe('seat 4');
    expect(await lastNote(b.sessionId)).toBe('wide grip'); // not this workout's own
    await workouts.discardSession(b.sessionId);
    expect(await lastNote()).toBe('wide grip');
    const open = await logWorkout(BENCH, [{ weight: 60, reps: 8 }], { finish: false });
    await workouts.updateSessionExerciseNotes(open.sessionExerciseId, 'still going');
    expect(await lastNote()).toBe('wide grip');
  });
});

describe('finishing late', () => {
  it('ends at the time given, but never before the last ticked set', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }], { finish: false });
    const end = async () => (await db.getFirstAsync<{ end_time: number }>('SELECT end_time FROM workout_sessions WHERE id = ?', [w.sessionId]))!.end_time;
    await setStart(w.sessionId, 1_000);
    await db.runAsync('UPDATE sets SET completed_at = 5000 WHERE id = ?', [w.setIds[0]!]);
    await workouts.finishSession(w.sessionId, { end_time: 5_000 });
    expect(await end()).toBe(5_000);
    await workouts.finishSession(w.sessionId, { end_time: 2_000 });
    expect(await end()).toBe(5_000);
  });
});

describe('moving a workout to another date', () => {
  const HOUR = 3_600_000;
  const session = async (id: string) =>
    (await db.getFirstAsync<{ start_time: number; end_time: number }>('SELECT start_time, end_time FROM workout_sessions WHERE id = ?', [id]))!;
  const place = async (w: { sessionId: string; setIds: string[] }, start: number) => {
    await db.runAsync('UPDATE workout_sessions SET start_time = ?, end_time = ? WHERE id = ?', [start, start + HOUR, w.sessionId]);
    for (const [i, id] of w.setIds.entries()) await db.runAsync('UPDATE sets SET completed_at = ? WHERE id = ? AND is_completed = 1', [start + (i + 1) * 60_000, id]);
  };

  it('keeps its length across a clock change, and takes its sets along', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }, { weight: 60, reps: 8, done: false }]);
    await place(w, new Date(2026, 9, 26, 18, 0).getTime()); // the day after the clocks went back
    const to = new Date(2026, 9, 24, 18, 0).getTime(); // the day before
    await workouts.moveSession(w.sessionId, to);
    expect(await session(w.sessionId)).toEqual({ start_time: to, end_time: to + HOUR });
    const times = await db.getAllAsync<{ completed_at: number | null }>('SELECT completed_at FROM sets WHERE session_exercise_id = ? ORDER BY order_index', [w.sessionExerciseId]);
    expect(times.map((t) => t.completed_at)).toEqual([to + 60_000, null]);
  });

  it('the PR badges and the plan’s next day follow the date, both ways', async () => {
    const day = (d: number) => new Date(2026, 9, d, 18, 0).getTime();
    const first = await logWorkout(BENCH, [{ weight: 80, reps: 5 }]);
    const heavy = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    const light = await logWorkout(BENCH, [{ weight: 90, reps: 5 }]);
    await place(first, day(1));
    await place(light, day(10));
    await place(heavy, day(20));
    await db.runAsync("UPDATE workout_sessions SET plan_day_id = 'push' WHERE id = ?", [heavy.sessionId]);
    await db.runAsync("UPDATE workout_sessions SET plan_day_id = 'pull' WHERE id = ?", [light.sessionId]);
    const badges = async () => [Object.keys(await getSessionPRs(light.sessionId)).length, Object.keys(await getSessionPRs(heavy.sessionId)).length];
    expect(await badges()).toEqual([1, 1]);
    expect(await lastPlanDayId(['push', 'pull'])).toBe('push');
    await workouts.moveSession(heavy.sessionId, day(5)); // now the 90 kg comes after the 100 kg
    expect(await badges()).toEqual([0, 1]);
    expect(await lastPlanDayId(['push', 'pull'])).toBe('pull');
    await workouts.moveSession(heavy.sessionId, day(20));
    expect(await badges()).toEqual([1, 1]);
  });

  it('refuses a length that ends in the future, but never blocks an edit of something else', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    const { end_time } = (await session(w.sessionId))!;
    await expect(workouts.updateSessionDetails(w.sessionId, { end_time: Date.now() + HOUR })).rejects.toThrow('future');
    await db.runAsync('UPDATE workout_sessions SET end_time = ? WHERE id = ?', [Date.now() + HOUR, w.sessionId]); // the clock was wrong then
    const wrong = (await session(w.sessionId))!.end_time;
    await workouts.updateSessionDetails(w.sessionId, { title: 'Push', end_time: wrong });
    expect((await session(w.sessionId))!.end_time).toBe(wrong);
    expect(end_time).toBeLessThanOrEqual(Date.now());
  });

  it('refuses the future and changes nothing', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    await place(w, new Date(2026, 9, 20, 18, 0).getTime());
    const before = await session(w.sessionId);
    await expect(workouts.moveSession(w.sessionId, Date.now() - HOUR / 2)).rejects.toThrow('future');
    expect(await session(w.sessionId)).toEqual(before);
  });

  it('a new length with the same start moves nothing else', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    const start = new Date(2026, 9, 20, 18, 0).getTime();
    await place(w, start);
    await workouts.updateSessionDetails(w.sessionId, { title: ' Push ', start_time: start, end_time: start + 2 * HOUR, notes: '', rpe: 8 });
    expect(await session(w.sessionId)).toEqual({ start_time: start, end_time: start + 2 * HOUR });
    expect(await db.getFirstAsync('SELECT completed_at FROM sets WHERE id = ?', [w.setIds[0]!])).toEqual({ completed_at: start + 60_000 });
  });
});

describe('logging a past workout', () => {
  const at = (d: number, h = 18) => new Date(2026, 9, d, h, 0).getTime();

  it('fills in the numbers from before that day, and leaves the plan alone', async () => {
    const t = await createTemplate('Push', [templateExerciseSchema.parse({ exercise_id: BENCH, order_index: 0, target_sets: 1, target_reps: 8, rest_seconds: 90, target_weight_kg: 50 })], { planDayId: 'push' });
    const early = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    const late = await logWorkout(BENCH, [{ weight: 80, reps: 8 }]);
    await db.runAsync('UPDATE workout_sessions SET start_time = ?, end_time = ? WHERE id = ?', [at(1), at(1, 19), early.sessionId]);
    await db.runAsync("UPDATE workout_sessions SET start_time = ?, end_time = ?, plan_day_id = 'pull' WHERE id = ?", [at(20), at(20, 19), late.sessionId]);

    const id = await workouts.createPastSession({ templateId: t.id, title: 'Push', start_time: at(10), end_time: at(10, 19) });
    const set = await db.getFirstAsync<{ id: string; weight_kg: number; is_completed: number }>(
      'SELECT s.id, s.weight_kg, s.is_completed FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ?', [id]);
    expect(set).toMatchObject({ weight_kg: 60, is_completed: 0 });
    // Left empty (app closed before a set was ticked), even a newer one doesn't move the plan.
    await workouts.createPastSession({ templateId: t.id, title: 'Push', start_time: at(25), end_time: at(25, 19) });
    expect(await lastPlanDayId(['push', 'pull'])).toBe('pull');
    await workouts.setCompleted(set!.id, true);
    expect(await db.getFirstAsync('SELECT completed_at FROM sets WHERE id = ?', [set!.id])).toEqual({ completed_at: at(10, 19) });
    expect(await lastPlanDayId(['push', 'pull'])).toBe('pull'); // the later workout still decides
  });

  it('refuses a workout that would end in the future', async () => {
    await expect(workouts.createPastSession({ templateId: null, title: null, start_time: Date.now() - 1000, end_time: Date.now() + 60_000 })).rejects.toThrow('ended already');
    expect(await db.getAllAsync('SELECT id FROM workout_sessions')).toEqual([]);
  });
});

describe('undo “Delete set”', () => {
  const order = async (se: string) =>
    (await db.getAllAsync<{ weight_kg: number; is_completed: number; completed_at: number | null }>(
      'SELECT weight_kg, is_completed, completed_at FROM sets WHERE session_exercise_id = ? AND deleted_at IS NULL ORDER BY order_index', [se]));

  it('puts the set back with its values, tick and time, as a new row', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }, { weight: 70, reps: 6 }, { weight: 80, reps: 4 }]);
    const before = await order(w.sessionExerciseId);
    const row = await workouts.removeSet(w.setIds[1]!);
    expect((await order(w.sessionExerciseId)).map((s) => s.weight_kg)).toEqual([60, 80]);
    expect(await workouts.removeSet(w.setIds[1]!)).toBeNull(); // gone already
    const id = await workouts.restoreSet(row!);
    expect(id).not.toBe(w.setIds[1]);
    expect(await order(w.sessionExerciseId)).toEqual(before);
  });

  it('keeps a clear order when a set was added meanwhile', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }, { weight: 70, reps: 6 }], { finish: false });
    const row = await workouts.removeSet(w.setIds[1]!);
    await workouts.addSet(w.sessionExerciseId); // takes the free place, copied from the 60 kg set
    await workouts.restoreSet(row!);
    expect((await order(w.sessionExerciseId)).map((s) => s.weight_kg)).toEqual([60, 70, 60]);
    const indexes = await db.getAllAsync<{ order_index: number }>('SELECT order_index FROM sets WHERE session_exercise_id = ? AND deleted_at IS NULL ORDER BY order_index', [w.sessionExerciseId]);
    expect(indexes.map((r) => r.order_index)).toEqual([0, 1, 2]);
  });

  it('does nothing when the exercise was removed', async () => {
    const w = await logWorkout(BENCH, [{ weight: 60, reps: 8 }], { finish: false });
    const row = await workouts.removeSet(w.setIds[0]!);
    await workouts.removeSessionExercise(w.sessionExerciseId);
    expect(await workouts.restoreSet(row!)).toBeNull();
  });
});

describe('ticking a set in a finished workout', () => {
  const completedAt = async (id: string) =>
    (await db.getFirstAsync<{ completed_at: number }>('SELECT completed_at FROM sets WHERE id = ?', [id]))!.completed_at;

  it('dates it next to its neighbours, so records keep their order', async () => {
    const w = await logWorkout(BENCH, [{ weight: 100, reps: 5 }, { weight: 100, reps: 5, done: false }, { weight: 100, reps: 5 }]);
    await db.runAsync('UPDATE sets SET completed_at = 1000 WHERE id = ?', [w.setIds[0]!]);
    await db.runAsync('UPDATE sets SET completed_at = 2000 WHERE id = ?', [w.setIds[2]!]);
    await workouts.setCompleted(w.setIds[1]!, true);
    expect(await completedAt(w.setIds[1]!)).toBe(1000);

    await workouts.setCompleted(w.setIds[0]!, false);
    await workouts.setCompleted(w.setIds[1]!, false);
    await workouts.setCompleted(w.setIds[0]!, true);
    expect(await completedAt(w.setIds[0]!)).toBe(2000); // nothing before it: the one after
  });

  it('uses the end of the workout when nothing else is ticked', async () => {
    const w = await logWorkout(BENCH, [{ weight: 100, reps: 5, done: false }]);
    await db.runAsync('UPDATE workout_sessions SET end_time = 5000 WHERE id = ?', [w.sessionId]);
    await workouts.setCompleted(w.setIds[0]!, true);
    expect(await completedAt(w.setIds[0]!)).toBe(5000);
  });
});

describe('lock-screen "Complete set" (2.11)', () => {
  it('picks the next unticked set from the current exercise and fills blanks from last time', async () => {
    await logWorkout(BENCH, [{ weight: 100, reps: 5 }, { weight: 100, reps: 4 }]); // last time
    const now = await logWorkout(BENCH, [{ weight: 102.5, reps: 5 }, { weight: null, reps: null, done: false }], { finish: false });
    await workouts.addExerciseToSession(now.sessionId, SQUAT);

    const next = await workouts.prepareNextSet(now.sessionId, 0);
    expect(next).toMatchObject({ setId: now.setIds[1], exerciseIndex: 0 });
    const filled = await db.getFirstAsync<{ weight_kg: number; reps: number }>('SELECT weight_kg, reps FROM sets WHERE id = ?', [now.setIds[1]!]);
    expect(filled).toEqual({ weight_kg: 100, reps: 4 }); // set 2 last time

    await workouts.setCompleted(now.setIds[1]!, true);
    expect((await workouts.prepareNextSet(now.sessionId, 0))?.exerciseIndex).toBe(1); // moves on to squat
  });

  it('skips a last session where the exercise was never ticked, and can stick to the same routine', async () => {
    const own = await logWorkout(BENCH, [{ weight: 80, reps: 8 }]);
    const other = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    const skipped = await logWorkout(BENCH, [{ weight: 120, reps: 1, done: false }]);
    const now = await logWorkout(BENCH, [{ weight: null, reps: null, done: false }], { finish: false });
    await setStart(own.sessionId, 1_000);
    await setStart(other.sessionId, 2_000);
    await setStart(skipped.sessionId, 3_000);
    const routine = '00000000-0000-4000-9000-000000000001';
    await db.runAsync('UPDATE workout_sessions SET template_id = ? WHERE id IN (?, ?)', [routine, own.sessionId, now.sessionId]);
    const weight = async () => (await db.getFirstAsync<{ weight_kg: number }>('SELECT weight_kg FROM sets WHERE id = ?', [now.setIds[0]!]))!.weight_kg;

    await workouts.prepareNextSet(now.sessionId, 0, 'same_routine');
    expect(await weight()).toBe(80);
    await workouts.updateSet(now.setIds[0]!, { weight_kg: null, reps: null });
    await workouts.prepareNextSet(now.sessionId, 0, 'last_session');
    expect(await weight()).toBe(100);
  });

  it('returns null when everything is done', async () => {
    const { sessionId } = await logWorkout(BENCH, [{ weight: 100, reps: 5 }], { finish: false });
    expect(await workouts.prepareNextSet(sessionId, 0)).toBeNull();
  });
});
