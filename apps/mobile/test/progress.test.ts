import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GENERATED_NOTICE, comparisonText, generatePlan, planFromPreset, templateExerciseSchema, weeklySets, type GeneratorInput } from '@gym/shared';
import { db } from '../src/db/client';
import * as mutate from '../src/db/mutate';
import { GENERATED_FOLDER, saveGeneratedPlan } from '../src/db/repositories/plan';
import { sessionSummary } from '../src/db/repositories/summary';
import { createTemplate } from '../src/db/repositories/templates';
import * as workouts from '../src/db/repositories/workouts';
import { useActiveWorkoutStore } from '../src/state/activeWorkoutStore';
import { getSettings, useSettingsStore } from '../src/state/settingsStore';
import { BENCH, SQUAT, freshApp, logWorkout, rows } from './helpers';

beforeEach(async () => {
  await freshApp();
});

const setStart = (id: string, t: number) => db.runAsync('UPDATE workout_sessions SET start_time = ? WHERE id = ?', [t, id]);

describe('sessionSummary', () => {
  it('shows records first, then every exercise against last time', async () => {
    const before = await logWorkout(BENCH, [{ weight: 60, reps: 8 }]);
    await setStart(before.sessionId, 1_000);
    const now = await logWorkout(BENCH, [{ weight: 40, reps: 10, type: 'warmup' }, { weight: 62.5, reps: 8 }, { weight: 62.5, reps: 7 }, { weight: 70, reps: 8, done: false }]);
    const s = (await sessionSummary(now.sessionId))!;
    expect(s).toMatchObject({ title: 'Test', sets: 3, volume_kg: 62.5 * 15 });
    expect(s.prs).toEqual([{ id: now.sessionExerciseId, exercise: 'Bench Press (Barbell)', kinds: ['e1rm', 'max_weight', 'max_volume'] }]);
    expect(s.changes.map((c) => [c.exercise, comparisonText(c.result, 'metric')])).toEqual([['Bench Press (Barbell)', '+2.5 kg']]);
  });

  it('compares with the workout before it, not a later one, and knows a first time', async () => {
    const past = await logWorkout(SQUAT, [{ weight: 100, reps: 5 }]);
    const later = await logWorkout(SQUAT, [{ weight: 140, reps: 5 }]);
    await setStart(past.sessionId, 1_000);
    await setStart(later.sessionId, 2_000);
    expect((await sessionSummary(past.sessionId))!.changes[0]!.result.kind).toBe('new');
    expect((await sessionSummary(later.sessionId))!.changes[0]!.result).toMatchObject({ kind: 'up', delta: 40 });
  });

  it('compares within the routine when "Previous values from" says so', async () => {
    const te = (kg: number) => templateExerciseSchema.parse({ exercise_id: BENCH, order_index: 0, target_sets: 1, target_reps: 5, rest_seconds: 60, target_weight_kg: kg });
    const heavy = await createTemplate('Heavy', [te(100)]);
    const light = await createTemplate('Light', [te(60)]);
    let clock = 0;
    const train = async (templateId: string, kg: number) => {
      const id = await workouts.startSession({ templateId });
      const s = await db.getFirstAsync<{ id: string }>('SELECT s.id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id WHERE se.session_id = ?', [id]);
      await workouts.updateSet(s!.id, { weight_kg: kg, reps: 5 });
      await workouts.setCompleted(s!.id, true);
      await workouts.finishSession(id);
      await setStart(id, (clock += 1_000));
      return id;
    };
    await train(light.id, 60);
    await train(heavy.id, 100);
    const last = await train(light.id, 62.5);
    const change = async () => comparisonText((await sessionSummary(last))!.changes[0]!.result, 'metric');
    expect(await change()).toBe('−37.5 kg');
    await useSettingsStore.getState().update({ previous_source: 'same_routine' });
    expect(await change()).toBe('+2.5 kg');
    expect(await sessionSummary(last)).toMatchObject({ sameRoutine: true });
  });

  it('leaves out exercises with nothing but warm-ups, and an open or deleted workout', async () => {
    const warm = await logWorkout(BENCH, [{ weight: 20, reps: 10, type: 'warmup' }]);
    expect((await sessionSummary(warm.sessionId))!.changes).toEqual([]);
    const open = await logWorkout(BENCH, [{ weight: 60, reps: 8 }], { finish: false });
    expect(await sessionSummary(open.sessionId)).toBeNull();
    await workouts.discardSession(warm.sessionId);
    expect(await sessionSummary(warm.sessionId)).toBeNull();
  });

  it('is offered after finishing, and gone when a new workout starts', async () => {
    const store = useActiveWorkoutStore.getState;
    await store().start({ draft: [templateExerciseSchema.parse({ exercise_id: BENCH, order_index: 0, target_sets: 1, target_reps: 5, rest_seconds: 60 })] });
    const id = store().sessionId!;
    await store().finish();
    expect(store()).toMatchObject({ sessionId: null, summaryFor: id });
    await store().start({});
    expect(store().summaryFor).toBeNull();
    await store().discard();
    expect(store().summaryFor).toBeNull();
  });
});

describe('“Try a heavier weight” → Use', () => {
  it('changes only the working sets that aren’t ticked', async () => {
    const w = await logWorkout(BENCH, [
      { weight: 30, reps: 10, type: 'warmup', done: false },
      { weight: 60, reps: 12 },
      { weight: 60, reps: 12, done: false },
      { weight: 40, reps: 12, type: 'drop', done: false },
    ], { finish: false });
    await workouts.applyWorkingWeight(w.sessionExerciseId, 62.5);
    const kg = await db.getAllAsync<{ w: number }>('SELECT weight_kg AS w FROM sets WHERE session_exercise_id = ? ORDER BY order_index', [w.sessionExerciseId]);
    expect(kg.map((s) => s.w)).toEqual([30, 60, 62.5, 40]);
  });
});

describe('saveGeneratedPlan', () => {
  const input: GeneratorInput = { split: 'full_body', days: 2, level: 'new', goal: 'general', equipment: 'gym', minutes: 60 };
  const templates = () => rows('workout_templates');

  it('makes a routine per day, linked to a new plan, with empty weights and the notice', async () => {
    const plan = generatePlan(input);
    await saveGeneratedPlan(plan);
    const saved = getSettings().training_plan!;
    expect(saved).toMatchObject({ preset: null, days: [{ name: 'Full body A' }, { name: 'Full body B' }] });
    const all = await templates();
    expect(all).toHaveLength(2);
    for (const t of all) {
      expect(t).toMatchObject({ folder: GENERATED_FOLDER, notes: GENERATED_NOTICE });
      expect(t.plan_day_id).toBe(saved.days.find((d) => d.name === t.title)!.id);
    }
    // Reloaded from the database, not only in memory.
    useSettingsStore.setState({ training_plan: null });
    await useSettingsStore.getState().load();
    expect(getSettings().training_plan).toEqual(saved);

    const a = all.find((t) => t.title === 'Full body A')!;
    const id = await workouts.startSession({ templateId: a.id as string });
    const sets = await db.getAllAsync<{ weight_kg: number | null; reps: number | null; duration_s: number | null; name: string }>(
      `SELECT s.weight_kg, s.reps, s.duration_s, e.name FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
       JOIN exercise_definitions e ON e.id = se.exercise_id WHERE se.session_id = ? ORDER BY se.order_index, s.order_index`, [id]);
    expect(sets.length).toBe(plan.days[0]!.exercises.reduce((n, e) => n + e.sets, 0));
    expect(sets.every((s) => s.weight_kg === null && s.reps === null)).toBe(true);
    expect(sets.find((s) => s.name === 'Plank')).toMatchObject({ duration_s: 30 });
    expect(weeklySets(plan, input).legs).toBeGreaterThanOrEqual(4);
  });

  it('keeps the routines of the plan it replaces, without their day, and other settings', async () => {
    await useSettingsStore.getState().update({ training_plan: planFromPreset('push_pull_cardio'), default_rest_seconds: 150 });
    const own = await createTemplate('Push A', [templateExerciseSchema.parse({ exercise_id: BENCH, order_index: 0, target_sets: 1, target_reps: 5, rest_seconds: 60 })], { planDayId: 'push' });
    await saveGeneratedPlan(generatePlan(input));
    expect((await mutate.getRecord('workout_templates', own.id))!).toMatchObject({ title: 'Push A', plan_day_id: null, deleted_at: null });
    await useSettingsStore.getState().load();
    expect(getSettings()).toMatchObject({ default_rest_seconds: 150, training_plan: { days: [{ name: 'Full body A' }, { name: 'Full body B' }] } });
  });

  it('changes nothing when saving fails', async () => {
    await useSettingsStore.getState().update({ training_plan: planFromPreset('push_pull_cardio') });
    const plan = generatePlan(input);
    // The second day is broken: the whole save has to fail, not just that routine.
    plan.days[1]!.exercises[0] = { ...plan.days[1]!.exercises[0]!, exercise_id: 'not-an-id' };
    await expect(saveGeneratedPlan(plan)).rejects.toThrow();
    expect(await templates()).toEqual([]);
    expect(getSettings().training_plan!.preset).toBe('push_pull_cardio');
    await useSettingsStore.getState().load();
    expect(getSettings().training_plan!.preset).toBe('push_pull_cardio');
    vi.restoreAllMocks();
  });
});
