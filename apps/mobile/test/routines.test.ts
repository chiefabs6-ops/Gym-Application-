import { beforeEach, describe, expect, it } from 'vitest';
import { templateExerciseSchema, workoutTemplateRowSchema, type TemplateExercise } from '@gym/shared';
import { db } from '../src/db/client';
import { getRecord } from '../src/db/mutate';
import {
  createExercise,
  findNameClash,
  setExerciseArchived,
  updateExercise,
} from '../src/db/repositories/exercises';
import {
  copyTitle,
  createTemplate,
  duplicateTemplate,
  listFolders,
  renameFolder,
  updateTemplate,
} from '../src/db/repositories/templates';
import { saveSessionAsRoutine } from '../src/db/repositories/plan';
import * as workouts from '../src/db/repositories/workouts';
import { BENCH, SQUAT, freshApp } from './helpers';

beforeEach(async () => {
  await freshApp();
});

const te = (exercise_id: string, extra: Partial<TemplateExercise> = {}): TemplateExercise =>
  templateExerciseSchema.parse({ exercise_id, order_index: 0, target_sets: 3, target_reps: 10, rest_seconds: 90, ...extra });

const sessionSets = (sessionId: string) =>
  db.getAllAsync<{ set_type: string; weight_kg: number | null; reps: number | null; exercise_id: string }>(
    `SELECT s.set_type, s.weight_kg, s.reps, se.exercise_id FROM sets s
     JOIN session_exercises se ON se.id = s.session_exercise_id
     WHERE se.session_id = ? ORDER BY se.order_index, s.order_index`,
    [sessionId],
  );

describe('routines: folders, duplicate, targets', () => {
  it('stores folders, lists them A→Z, and renames/removes them atomically', async () => {
    await createTemplate('Push A', [te(BENCH)], { folder: ' PPL ' });
    await createTemplate('Push B', [te(BENCH)], { folder: 'PPL' });
    await createTemplate('Legs', [te(SQUAT)], { folder: 'Arms & legs' });
    const loose = await createTemplate('Quick', [te(BENCH)]);
    expect(loose.folder).toBeNull();
    expect(await listFolders()).toEqual(['Arms & legs', 'PPL']);

    await renameFolder('PPL', 'Push Pull Legs');
    expect(await listFolders()).toEqual(['Arms & legs', 'Push Pull Legs']);
    await renameFolder('Arms & legs', null);
    expect(await listFolders()).toEqual(['Push Pull Legs']);
  });

  it('duplicates a routine with a unique "(copy)" title, same folder and exercises', async () => {
    const src = await createTemplate('Push', [te(BENCH, { sets: [{ set_type: 'warmup', reps: 10, weight_kg: 40, duration_s: null, distance_m: null }] })], {
      folder: 'PPL',
      notes: 'heavy week',
    });
    const id1 = await duplicateTemplate(src.id);
    const id2 = await duplicateTemplate(src.id);
    const c1 = await getRecord('workout_templates', id1);
    const c2 = await getRecord('workout_templates', id2);
    expect(c1).toMatchObject({ title: 'Push (copy)', folder: 'PPL', notes: 'heavy week' });
    expect(c1!.template_exercises).toEqual(src.template_exercises);
    expect(c2!.title).toBe('Push (copy 2)');
    expect(await copyTitle('Push (copy)')).toBe('Push (copy 3)');
  });

  it('duplicating from the editor copies the unsaved draft, not the stored routine', async () => {
    const src = await createTemplate('Push', [te(BENCH)]);
    const id = await duplicateTemplate(src.id, {
      title: 'Push',
      notes: null,
      folder: 'New folder',
      template_exercises: [te(SQUAT)],
    });
    const copy = await getRecord('workout_templates', id);
    expect(copy).toMatchObject({ title: 'Push (copy)', folder: 'New folder' });
    expect(copy!.template_exercises[0]!.exercise_id).toBe(SQUAT);
    expect((await getRecord('workout_templates', src.id))!.template_exercises[0]!.exercise_id).toBe(BENCH);
  });

  it('starting a routine uses per-set targets, and a rep range leaves reps empty', async () => {
    const t = await createTemplate('Mixed', [
      te(BENCH, {
        target_sets: 3,
        sets: [
          { set_type: 'warmup', reps: 12, weight_kg: 40, duration_s: null, distance_m: null },
          { set_type: 'working', reps: 5, weight_kg: 100, duration_s: null, distance_m: null },
          { set_type: 'drop', reps: 10, weight_kg: 70, duration_s: null, distance_m: null },
        ],
      }),
      te(SQUAT, { target_sets: 2, target_reps: null, rep_min: 8, rep_max: 12, target_weight_kg: 120 }),
    ]);
    const sessionId = await workouts.startSession({ templateId: t.id });
    expect(await sessionSets(sessionId)).toEqual([
      { set_type: 'warmup', weight_kg: 40, reps: 12, exercise_id: BENCH },
      { set_type: 'working', weight_kg: 100, reps: 5, exercise_id: BENCH },
      { set_type: 'drop', weight_kg: 70, reps: 10, exercise_id: BENCH },
      { set_type: 'working', weight_kg: 120, reps: null, exercise_id: SQUAT },
      { set_type: 'working', weight_kg: 120, reps: null, exercise_id: SQUAT },
    ]);
  });

  it('starts with last time’s numbers, unless the routine keeps its own', async () => {
    const t = await createTemplate('Push', [te(BENCH, { target_sets: 2, target_reps: 8, target_weight_kg: 60 })]);
    const first = await workouts.startSession({ templateId: t.id });
    expect((await sessionSets(first)).map((s) => [s.weight_kg, s.reps])).toEqual([[60, 8], [60, 8]]);
    const ids = await db.getAllAsync<{ id: string }>('SELECT s.id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ? ORDER BY s.order_index', [first]);
    await workouts.updateSet(ids[0]!.id, { weight_kg: 62.5, reps: 10 });
    await workouts.setCompleted(ids[0]!.id, true);
    await workouts.finishSession(first);

    const second = await workouts.startSession({ templateId: t.id });
    expect((await sessionSets(second)).map((s) => [s.weight_kg, s.reps])).toEqual([[62.5, 10], [62.5, 8]]);

    await updateTemplate(t.id, { keep_numbers: true });
    const fixed = await workouts.startSession({ templateId: t.id });
    expect((await sessionSets(fixed)).map((s) => [s.weight_kg, s.reps])).toEqual([[60, 8], [60, 8]]);
    expect(await getRecord('workout_templates', await duplicateTemplate(t.id))).toMatchObject({ keep_numbers: true });
  });

  it('keeps heavy and back-off sets apart when an exercise is in the routine twice', async () => {
    const t = await createTemplate('Bench twice', [
      te(BENCH, { target_sets: 1, target_reps: 5, target_weight_kg: 100 }),
      te(SQUAT, { order_index: 1, target_sets: 1 }),
      te(BENCH, { order_index: 2, target_sets: 1, target_reps: 12, target_weight_kg: 70 }),
    ]);
    const first = await workouts.startSession({ templateId: t.id });
    const ids = await db.getAllAsync<{ id: string }>('SELECT s.id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ? ORDER BY se.order_index', [first]);
    await workouts.updateSet(ids[0]!.id, { weight_kg: 102.5 });
    await workouts.updateSet(ids[2]!.id, { weight_kg: 72.5 });
    for (const s of ids) await workouts.setCompleted(s.id, true);
    await workouts.finishSession(first);
    const second = await workouts.startSession({ templateId: t.id });
    const bench = (await sessionSets(second)).filter((s) => s.exercise_id === BENCH);
    expect(bench.map((s) => [s.weight_kg, s.reps])).toEqual([[102.5, 5], [72.5, 12]]);
    // The lock-screen button uses the same rule for a blank second slot.
    const blank = await db.getAllAsync<{ id: string }>('SELECT s.id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ? ORDER BY se.order_index', [second]);
    await workouts.updateSet(blank[2]!.id, { weight_kg: null, reps: null });
    await workouts.prepareNextSet(second, 2);
    expect((await sessionSets(second))[2]).toMatchObject({ weight_kg: 72.5, reps: 12 });
  });

  describe('“last time” of an exercise that is in a workout twice', () => {
    const heavyAndBackOff = () =>
      createTemplate('Push A', [
        te(BENCH, { target_sets: 1, target_reps: 5, target_weight_kg: 60 }),
        te(BENCH, { order_index: 1, target_sets: 1, target_reps: 5, target_weight_kg: 40 }),
      ]);
    const slots = (id: string) =>
      db.getAllAsync<{ id: string }>('SELECT s.id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ? AND s.deleted_at IS NULL ORDER BY se.order_index, s.order_index', [id]);
    let clock = 0;
    /** Does the workout with these weights, one per exercise; null = not ticked. */
    const doIt = async (id: string, weights: (number | null)[]) => {
      for (const [i, s] of (await slots(id)).entries()) {
        if (weights[i] == null) continue;
        await workouts.updateSet(s.id, { weight_kg: weights[i], reps: 5 });
        await workouts.setCompleted(s.id, true);
      }
      await workouts.finishSession(id);
      clock += 1_000;
      await db.runAsync('UPDATE workout_sessions SET start_time = ? WHERE id = ?', [clock, id]);
    };
    const startsAt = async (templateId: string) => {
      const id = await workouts.startSession({ templateId });
      const weights = (await sessionSets(id)).map((s) => s.weight_kg);
      return { id, weights };
    };

    it('machine taken: skipped, then added again at the end', async () => {
      const t = await createTemplate('Push', [te(BENCH, { target_sets: 1, target_reps: 5, target_weight_kg: 60 })]);
      await doIt((await startsAt(t.id)).id, [80]);
      const second = await startsAt(t.id);
      await workouts.addExerciseToSession(second.id, BENCH);
      await doIt(second.id, [null, 85]);
      expect((await startsAt(t.id)).weights).toEqual([85]);
    });

    it('another routine has it once: the back-off slot keeps its own last weight', async () => {
      const a = await heavyAndBackOff();
      const b = await createTemplate('Push B', [te(BENCH, { target_sets: 1, target_reps: 5, target_weight_kg: 50 })]);
      await doIt((await startsAt(a.id)).id, [105, 75]);
      const other = await startsAt(b.id);
      expect(other.weights).toEqual([105]);
      await doIt(other.id, [95]);
      expect((await startsAt(a.id)).weights).toEqual([95, 75]);
    });

    it('the heavy slot was skipped last time: it goes back to the workout before', async () => {
      const a = await heavyAndBackOff();
      await doIt((await startsAt(a.id)).id, [102.5, 72.5]);
      await doIt((await startsAt(a.id)).id, [null, 75]);
      expect((await startsAt(a.id)).weights).toEqual([102.5, 75]);
    });

    it('a back-off slot that was never done keeps the routine’s numbers', async () => {
      const single = await createTemplate('Push', [te(BENCH, { target_sets: 1 })]);
      await doIt((await startsAt(single.id)).id, [100]);
      expect((await startsAt((await heavyAndBackOff()).id)).weights).toEqual([100, 40]);
    });
  });

  it('puts the routine’s note on the exercise, and “Save as routine” keeps the workout’s', async () => {
    const t = await createTemplate('Push', [te(BENCH, { notes: ' seat 4 ' }), te(SQUAT, { order_index: 1 })]);
    const id = await workouts.startSession({ templateId: t.id });
    const notes = (await db.getAllAsync<{ id: string; notes: string | null }>('SELECT id, notes FROM session_exercises WHERE session_id = ? ORDER BY order_index', [id]));
    expect(notes.map((n) => n.notes)).toEqual(['seat 4', null]);
    await workouts.updateSessionExerciseNotes(notes[1]!.id, 'narrow stance');
    await db.runAsync('UPDATE sets SET is_completed = 1 WHERE session_exercise_id IN (SELECT id FROM session_exercises WHERE session_id = ?)', [id]);
    await workouts.finishSession(id);
    const saved = await getRecord('workout_templates', await saveSessionAsRoutine(id, { title: 'Copy', folder: null, planDayId: null }));
    expect(saved!.template_exercises.map((e) => e.notes)).toEqual(['seat 4', 'narrow stance']);
  });

  it('a swapped exercise loses the routine’s note but keeps your own; swapping back returns it', async () => {
    const t = await createTemplate('Push', [te(BENCH, { notes: 'seat 4' })]);
    expect((await getRecord('workout_templates', await duplicateTemplate(t.id)))!.template_exercises[0]!.notes).toBe('seat 4');
    const id = await workouts.startSession({ templateId: t.id });
    const row = () => db.getFirstAsync<{ id: string; exercise_id: string; notes: string | null }>('SELECT id, exercise_id, notes FROM session_exercises WHERE session_id = ?', [id]);
    const slot = (await row())!.id;
    await workouts.replaceSessionExercise(slot, SQUAT);
    expect(await row()).toMatchObject({ exercise_id: SQUAT, notes: null });
    await workouts.replaceSessionExercise(slot, BENCH);
    expect(await row()).toMatchObject({ exercise_id: BENCH, notes: 'seat 4' });
    await workouts.updateSessionExerciseNotes(slot, 'go lighter');
    await workouts.replaceSessionExercise(slot, SQUAT);
    expect(await row()).toMatchObject({ exercise_id: SQUAT, notes: 'go lighter' });
  });

  it('still starts a routine saved before notes and “keep numbers” existed', async () => {
    const t = await createTemplate('Old', [te(BENCH, { target_sets: 1, target_reps: 8, target_weight_kg: 60 })]);
    const { notes: _n, ...old } = t.template_exercises[0]!;
    await db.runAsync('UPDATE workout_templates SET template_exercises = ? WHERE id = ?', [JSON.stringify([old]), t.id]);
    const id = await workouts.startSession({ templateId: t.id });
    expect((await sessionSets(id)).map((s) => [s.weight_kg, s.reps])).toEqual([[60, 8]]);
    const { keep_numbers: _k, ...row } = t;
    expect(workoutTemplateRowSchema.parse({ ...row, template_exercises: [old] })).toMatchObject({ keep_numbers: false, template_exercises: [{ notes: null }] });
  });

  it('“same routine” ignores workouts of other routines', async () => {
    const own = await createTemplate('Push', [te(BENCH, { target_sets: 1, target_reps: 8, target_weight_kg: 60 })]);
    const other = await createTemplate('Heavy', [te(BENCH, { target_sets: 1, target_reps: 3, target_weight_kg: 90 })]);
    const s = await workouts.startSession({ templateId: other.id });
    const [set] = await db.getAllAsync<{ id: string }>('SELECT s.id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ?', [s]);
    await workouts.setCompleted(set!.id, true);
    await workouts.finishSession(s);
    const numbers = async (previousSource: 'same_routine' | 'last_session') =>
      (await sessionSets(await workouts.startSession({ templateId: own.id, previousSource }))).map((x) => [x.weight_kg, x.reps]);
    expect(await numbers('same_routine')).toEqual([[60, 8]]);
    expect(await numbers('last_session')).toEqual([[90, 3]]);
  });

  it('rejects an invalid template (per-set list can’t be empty)', async () => {
    const t = await createTemplate('Push', [te(BENCH)]);
    await expect(updateTemplate(t.id, { template_exercises: [{ ...te(BENCH), sets: [] }] })).rejects.toThrow();
  });
});

describe('custom exercises', () => {
  const fields = { name: '  Cable  Crunch ', primary_muscle: 'core', equipment: 'cable', tracking_type: 'weight_reps' } as const;

  it('creates a custom exercise owned by the user, with a cleaned name', async () => {
    const ex = await createExercise(fields);
    expect(ex).toMatchObject({ name: 'Cable Crunch', archived_at: null });
    expect(ex.user_id).not.toBeNull();
  });

  it('detects name clashes ignoring case, against canonical and custom exercises', async () => {
    expect(await findNameClash('bench press (barbell)')).toBe('Bench Press (Barbell)');
    const ex = await createExercise(fields);
    expect(await findNameClash('cable crunch')).toBe('Cable Crunch');
    expect(await findNameClash('Cable Crunch', ex.id)).toBeNull(); // editing itself
    await setExerciseArchived(ex.id, true);
    expect(await findNameClash('cable crunch')).toBeNull(); // archived names are free again
  });

  it('edits and archives/unarchives custom exercises, but never canonical ones', async () => {
    const ex = await createExercise(fields);
    await updateExercise(ex.id, { ...fields, name: 'Kneeling Cable Crunch', equipment: 'cable' });
    expect((await getRecord('exercise_definitions', ex.id))!.name).toBe('Kneeling Cable Crunch');

    await setExerciseArchived(ex.id, true);
    expect((await getRecord('exercise_definitions', ex.id))!.archived_at).toBeGreaterThan(0);
    await setExerciseArchived(ex.id, false);
    expect((await getRecord('exercise_definitions', ex.id))!.archived_at).toBeNull();

    await expect(updateExercise(BENCH, fields)).rejects.toThrow();
    await expect(setExerciseArchived(BENCH, true)).rejects.toThrow();
  });

  it('can be logged like any other exercise, and stays in history after archiving', async () => {
    const ex = await createExercise(fields);
    const sessionId = await workouts.startSession();
    await workouts.addExerciseToSession(sessionId, ex.id);
    await workouts.finishSession(sessionId);
    await setExerciseArchived(ex.id, true);
    const row = await db.getFirstAsync<{ name: string }>(
      `SELECT e.name FROM session_exercises se JOIN exercise_definitions e ON e.id = se.exercise_id WHERE se.session_id = ?`,
      [sessionId],
    );
    expect(row?.name).toBe('Cable Crunch');
  });
});

describe('supersets', () => {
  const groupsOf = (sessionId: string) =>
    db
      .getAllAsync<{ g: string | null }>(
        'SELECT superset_group AS g FROM session_exercises WHERE session_id = ? AND deleted_at IS NULL ORDER BY order_index',
        [sessionId],
      )
      .then((rows) => rows.map((r) => r.g));

  it('starting a routine and repeating a workout keep the supersets', async () => {
    const t = await createTemplate('SS', [
      te(BENCH, { order_index: 0, superset_group: 'x' }),
      te(SQUAT, { order_index: 1, superset_group: 'x' }),
      te(BENCH, { order_index: 2 }),
    ]);
    const sessionId = await workouts.startSession({ templateId: t.id });
    expect(await groupsOf(sessionId)).toEqual(['x', 'x', null]);
    await workouts.finishSession(sessionId);
    const again = await workouts.startSession({ repeatOf: sessionId });
    expect(await groupsOf(again)).toEqual(['x', 'x', null]);
  });

  it('links and unlinks exercises in a live workout', async () => {
    const sessionId = await workouts.startSession();
    for (const ex of [BENCH, SQUAT, BENCH]) await workouts.addExerciseToSession(sessionId, ex);
    await workouts.setSessionSupersets(sessionId, ['a', 'a', null]);
    expect(await groupsOf(sessionId)).toEqual(['a', 'a', null]);
    await workouts.setSessionSupersets(sessionId, ['a', null, null]); // a lone member is not a superset
    expect(await groupsOf(sessionId)).toEqual([null, null, null]);
  });
});
