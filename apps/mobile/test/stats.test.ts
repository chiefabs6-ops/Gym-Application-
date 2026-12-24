import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/client';
import { addExerciseToSession, discardSession, finishSession, removeSessionExercise, setCompleted, startSession, updateSet } from '../src/db/repositories/workouts';
import { HISTORY_PAGE_SQL, HISTORY_SINCE_SQL, HISTORY_SQL, HISTORY_VERSION_SQL, historySearchSql, WORKOUT_TITLES_SQL, namesPreview, PLAN_DAY_LAST_SQL, strengthProgress, muscleSets, type HistorySession } from '../src/db/repositories/stats';
import { detectPRs, LOWER_IS_BETTER, PR_KINDS, setMetrics, type PersonalBests, type SetType, type TrackingType } from '@gym/shared';
import { matchesName } from '../src/db/search';
import { getSessionPRCount, getSessionPRCounts, getSessionPRs } from '../src/services/prEngine';
import { BENCH, SQUAT, freshApp, logWorkout } from './helpers';

beforeEach(async () => {
  await freshApp();
});

const setStart = (sessionId: string, t: number) =>
  db.runAsync('UPDATE workout_sessions SET start_time = ? WHERE id = ?', [t, sessionId]);

describe('history version', () => {
  const version = async () => (await db.getFirstAsync<{ v: string }>(HISTORY_VERSION_SQL))!.v;

  it('changes when a finished workout is edited or deleted, not while one is in progress', async () => {
    const done = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    const before = await version();
    const open = await logWorkout(SQUAT, [{ weight: 100, reps: 5 }], { finish: false });
    await updateSet(open.setIds[0]!, { reps: 6 });
    expect(await version()).toBe(before);

    await updateSet(done.setIds[0]!, { reps: 6 });
    const edited = await version();
    expect(edited).not.toBe(before);
    await discardSession(done.sessionId);
    expect(await version()).not.toBe(edited);
  });

  it('changes when a restore updates a row that is not the newest', async () => {
    const old = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await db.runAsync('UPDATE sets SET updated_at = 1000 WHERE id = ?', [old.setIds[0]!]);
    const before = await version();
    await db.runAsync('UPDATE sets SET updated_at = 2000, weight_kg = 200 WHERE id = ?', [old.setIds[0]!]);
    expect(await version()).not.toBe(before);
  });
});

describe('PR counts for a whole page', () => {
  const PULL_UP = '00000000-0000-4000-8000-000000000008';
  const PLANK = '00000000-0000-4000-8000-000000000022';
  const RUN = '00000000-0000-4000-8000-000000000024';

  /** The rule in plain code: a set beats the best of every set done before it. Independent of the SQL. */
  async function expectedPRs(sessionId: string): Promise<Record<string, string[]>> {
    const all = await db.getAllAsync<{
      id: string; ws: string; ex: string; type: TrackingType; set_type: SetType;
      weight_kg: number | null; reps: number | null; duration_s: number | null; distance_m: number | null;
    }>(
      `SELECT s.id, ws.id AS ws, se.exercise_id AS ex, e.tracking_type AS type, s.set_type, s.weight_kg, s.reps, s.duration_s, s.distance_m
       FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id JOIN workout_sessions ws ON ws.id = se.session_id
       JOIN exercise_definitions e ON e.id = se.exercise_id
       WHERE s.is_completed = 1 AND s.deleted_at IS NULL AND se.deleted_at IS NULL AND ws.deleted_at IS NULL
       ORDER BY ws.start_time, s.completed_at, se.order_index, s.order_index`,
    );
    const bests = new Map<string, PersonalBests>();
    const out: Record<string, string[]> = {};
    for (const s of all) {
      if (s.set_type === 'warmup') continue;
      const best = bests.get(s.ex) ?? {};
      const kinds = detectPRs(s, best, s.type);
      if (kinds.length > 0 && s.ws === sessionId) out[s.id] = kinds;
      const now = setMetrics(s);
      for (const k of PR_KINDS) {
        const [a, b] = [best[k], now[k]];
        if (b !== null) best[k] = a == null ? b : LOWER_IS_BETTER.has(k) ? Math.min(a, b) : Math.max(a, b);
      }
      bests.set(s.ex, best);
    }
    return out;
  }

  it('match the plain rule for every kind of exercise, and the workout page', async () => {
    const timed = async (sessionId: string, patch: { duration_s?: number; distance_m?: number }) =>
      db.runAsync(
        `UPDATE sets SET duration_s = ?, distance_m = ? WHERE session_exercise_id IN (SELECT id FROM session_exercises WHERE session_id = ?)`,
        [patch.duration_s ?? null, patch.distance_m ?? null, sessionId],
      );
    const ids: string[] = [];
    const plans = [
      [BENCH, [{ weight: 60, reps: 8 }, { weight: 60, reps: 8 }]],
      [BENCH, [{ weight: 40, reps: 10, type: 'warmup' as const }, { weight: 65, reps: 8 }, { weight: 65, reps: 9 }]],
      [PULL_UP, [{ weight: null, reps: 8 }]],
      [PULL_UP, [{ weight: null, reps: 10 }, { weight: 5, reps: 5 }]],
      [BENCH, [{ weight: 65, reps: 9 }, { weight: 70, reps: 3, done: false }]],
      [SQUAT, [{ weight: 100, reps: 5 }]],
      [SQUAT, [{ weight: 105, reps: 5 }]],
      [PLANK, [{ weight: null, reps: null }]],
      [PLANK, [{ weight: null, reps: null }]],
      [RUN, [{ weight: null, reps: null }]],
      [RUN, [{ weight: null, reps: null }]],
    ] as const;
    for (const [i, [exercise, sets]] of plans.entries()) {
      const w = await logWorkout(exercise, [...sets]);
      await setStart(w.sessionId, (i + 1) * 1_000);
      ids.push(w.sessionId);
    }
    await timed(ids[7]!, { duration_s: 60 });
    await timed(ids[8]!, { duration_s: 75 });
    await timed(ids[9]!, { duration_s: 1500, distance_m: 5000 });
    await timed(ids[10]!, { duration_s: 1300, distance_m: 4500 }); // shorter but faster: best pace
    await discardSession(ids[5]!); // deleted: the next squat has nothing to beat
    const counts = await getSessionPRCounts(ids);
    for (const id of ids) {
      const expected = await expectedPRs(id);
      expect(await getSessionPRs(id)).toEqual(expected);
      expect(counts[id]).toBe(Object.keys(expected).length);
    }
    expect(await expectedPRs(ids[10]!)).toEqual({ [Object.keys(await getSessionPRs(ids[10]!))[0]!]: ['best_pace'] });
    expect(counts[ids[6]!]).toBe(0);
    expect(await getSessionPRCounts([])).toEqual({});
  });
});

describe('History search', () => {
  const find = async (text: string, exercises: string[] = []) => {
    const titles = (await db.getAllAsync<{ title: string }>(WORKOUT_TITLES_SQL)).map((t) => t.title).filter((t) => matchesName(t, text));
    return (await db.getAllAsync<HistorySession>(historySearchSql(titles.length, exercises.length), [...titles, ...exercises, 50, 0])).map((r) => r.id);
  };

  it('finds a workout by its name or by an exercise in it, newest first', async () => {
    const a = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    const b = await logWorkout(SQUAT, [{ weight: 100, reps: 5 }]);
    const c = await logWorkout(BENCH, [{ weight: 65, reps: 8 }]);
    for (const [i, w] of [a, b, c].entries()) await setStart(w.sessionId, (i + 1) * 1_000);
    await db.runAsync("UPDATE workout_sessions SET title = 'Ćwiczenia: 100% nogi' WHERE id = ?", [b.sessionId]);
    expect(await find('bench', [BENCH])).toEqual([c.sessionId, a.sessionId]);
    expect(await find('NOGI')).toEqual([b.sessionId]);
    expect(await find('nogi cwi')).toEqual([b.sessionId]); // any order, no accents needed
    expect(await find('%')).toEqual([b.sessionId]); // just a character
    expect(await find('_')).toEqual([]);
    await removeSessionExercise(a.sessionExerciseId);
    expect(await find('bench', [BENCH])).toEqual([c.sessionId]);
  });
});

describe('History list', () => {
  it('totals each finished workout and lists its exercises', async () => {
    const a = await logWorkout(BENCH, [{ weight: 100, reps: 5 }, { weight: 60, reps: 10, type: 'warmup' }]);
    await logWorkout(SQUAT, [{ weight: 100, reps: 5 }], { finish: false }); // still open: not listed
    const rows = await db.getAllAsync<HistorySession>(HISTORY_SQL);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: a.sessionId, sets_done: 2, volume_kg: 500, distance_m: 0 });
    expect(rows[0]!.names!.split('\n')).toHaveLength(1);
  });

  it('can be limited to workouts since a day (Stats)', async () => {
    const old = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    const recent = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    await setStart(old.sessionId, 999);
    await setStart(recent.sessionId, 1_000);
    expect((await db.getAllAsync<HistorySession>(HISTORY_SINCE_SQL, [1_000])).map((r) => r.id)).toEqual([recent.sessionId]);
  });

  it('pages newest first with no cap on the total', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const w = await logWorkout(BENCH, [{ weight: 50, reps: 5 }]);
      await setStart(w.sessionId, (i + 1) * 1_000);
      ids.push(w.sessionId);
    }
    const page1 = await db.getAllAsync<HistorySession>(HISTORY_PAGE_SQL, [2, 0]);
    const page2 = await db.getAllAsync<HistorySession>(HISTORY_PAGE_SQL, [2, 2]);
    const page3 = await db.getAllAsync<HistorySession>(HISTORY_PAGE_SQL, [2, 4]);
    expect(page1.map((r) => r.id)).toEqual([ids[4], ids[3]]);
    expect(page2.map((r) => r.id)).toEqual([ids[2], ids[1]]);
    expect(page3.map((r) => r.id)).toEqual([ids[0]]);
    expect(await db.getAllAsync(HISTORY_SQL)).toHaveLength(5);
  });

  it('previews the first names and counts the rest', () => {
    expect(namesPreview('A\nB\nC\nD\nE')).toBe('A · B · C · +2');
    expect(namesPreview('A\nB')).toBe('A · B');
    expect(namesPreview(null)).toBe('');
  });
});

describe('PR count per workout', () => {
  it('counts sets that set a record, never on the first workout', async () => {
    const a = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    const b = await logWorkout(BENCH, [{ weight: 105, reps: 5 }, { weight: 110, reps: 5 }]);
    await setStart(a.sessionId, 1_000);
    await setStart(b.sessionId, 2_000);
    expect(await getSessionPRCount(a.sessionId)).toBe(0);
    expect(await getSessionPRCount(b.sessionId)).toBe(2); // two PR sets (matches the detail page)
  });
});

describe('Strength progress', () => {
  it('gives each lift its best set and its best from before the window', async () => {
    const a = await logWorkout(BENCH, [{ weight: 90, reps: 3 }]);
    const b = await logWorkout(BENCH, [{ weight: 90, reps: 6 }, { weight: 80, reps: 5 }]);
    await setStart(a.sessionId, 1_000);
    await setStart(b.sessionId, 5_000);
    const [bench] = await strengthProgress(2_000);
    expect(bench).toMatchObject({ weight_kg: 90, reps: 6, best_at: 5_000, had_prior: 1 });
    expect(bench!.e1rm).toBeCloseTo(108);
    expect(bench!.before_e1rm).toBeCloseTo(99);

    const [first] = await strengthProgress(0);
    expect(first!.before_e1rm).toBeNull();
  });
});

describe('Plan day dates', () => {
  it('returns the latest finished workout per plan day', async () => {
    const a = await logWorkout(BENCH, [{ weight: 50, reps: 5 }]);
    const b = await logWorkout(BENCH, [{ weight: 50, reps: 5 }]);
    await db.runAsync("UPDATE workout_sessions SET plan_day_id = 'push', start_time = 1000 WHERE id = ?", [a.sessionId]);
    await db.runAsync("UPDATE workout_sessions SET plan_day_id = 'push', start_time = 3000 WHERE id = ?", [b.sessionId]);
    expect(await db.getAllAsync(PLAN_DAY_LAST_SQL(2), ['push', 'pull'])).toEqual([{ plan_day_id: 'push', last_at: 3000 }]);
  });
});

describe('Sets per muscle', () => {
  it('counts ticked working sets per workout and main muscle', async () => {
    const w = await logWorkout(BENCH, [
      { weight: 40, reps: 10, type: 'warmup' },
      { weight: 100, reps: 5 },
      { weight: 100, reps: 5, type: 'failure' },
      { weight: 100, reps: 5, done: false },
    ]);
    await setStart(w.sessionId, 5_000);
    const q = await logWorkout(SQUAT, [{ weight: 100, reps: 5 }]);
    await setStart(q.sessionId, 6_000);
    expect(await muscleSets(0)).toEqual([
      { start_time: 5_000, muscle: 'chest', sets: 2, seconds: 0 },
      { start_time: 6_000, muscle: 'quads', sets: 1, seconds: 0 },
    ]);
  });

  it('leaves out deleted sets and exercises, deleted and open workouts, and old workouts', async () => {
    const a = await logWorkout(BENCH, [{ weight: 100, reps: 5 }, { weight: 100, reps: 5 }]);
    await db.runAsync('UPDATE sets SET deleted_at = 1 WHERE id = ?', [a.setIds[1]!]);
    const b = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await removeSessionExercise(b.sessionExerciseId);
    const c = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await discardSession(c.sessionId);
    await logWorkout(BENCH, [{ weight: 100, reps: 5 }], { finish: false });
    const old = await logWorkout(BENCH, [{ weight: 100, reps: 5 }]);
    await setStart(old.sessionId, 10);
    await setStart(a.sessionId, 5_000);
    expect(await muscleSets(1_000)).toEqual([{ start_time: 5_000, muscle: 'chest', sets: 1, seconds: 0 }]);
  });

  it('sums the time of cardio sets', async () => {
    const running = '00000000-0000-4000-8000-000000000024';
    const sessionId = await startSession({ title: 'Run' });
    await addExerciseToSession(sessionId, running);
    const set = await db.getFirstAsync<{ id: string }>('SELECT id FROM sets WHERE deleted_at IS NULL');
    await updateSet(set!.id, { distance_m: 5000, duration_s: 1500 });
    await setCompleted(set!.id, true);
    await finishSession(sessionId);
    const [row] = await muscleSets(0);
    expect(row).toMatchObject({ muscle: 'cardio', sets: 1, seconds: 1500 });
  });
});
