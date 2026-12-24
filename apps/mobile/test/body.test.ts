import { beforeEach, describe, expect, it } from 'vitest';
import {
  acceptRecalcPrompt,
  currentWeightKg,
  getTargetsForDate,
  logWeight,
  markPrompted,
  saveProfileAndGoal,
  setOverride,
  shouldPromptRecalc,
  weightHistory,
  trendDataFrom,
  weightTrend,
  updateWeight,
  deleteWeight,
  maintenanceEstimate,
  adoptMeasuredMaintenance,
  clearMeasuredMaintenance,
  dismissMaintenance,
  recalculateTargets,
} from '../src/db/repositories/body';
import { deleteEntry, quickAdd } from '../src/db/repositories/food';
import { addDaysToKey, maintenanceKcal } from '@gym/shared';
import { db } from '../src/db/client';
import { getSettings } from '../src/state/settingsStore';
import { freshApp } from './helpers';

const male = { birth_date: '1996-01-01', sex: 'male', height_cm: 180, activity: 'moderate' } as const;
const female = { birth_date: '1986-01-01', sex: 'female', height_cm: 160, activity: 'sedentary' } as const;
const loseHalf = { kind: 'lose', rate_kg_per_week: 0.5 } as const;
const TODAY = '2026-10-26';
const at = (key: string) => new Date(`${key}T12:00:00`);

beforeEach(async () => {
  await freshApp();
});

describe('body and targets', () => {
  it('works out targets from the profile, goal and weight', async () => {
    await logWeight(80, '2026-10-10', '2026-10-10');
    await saveProfileAndGoal(male, loseHalf, TODAY);
    expect(getTargetsForDate(TODAY)).toMatchObject({ protein_g: 160 });
  });

  it('uses the 7-day average weight, else the latest weigh-in', async () => {
    await logWeight(82, '2026-10-01', '2026-10-01');
    expect(await currentWeightKg(TODAY)).toBe(82); // nothing in the last 7 days → latest
    await logWeight(80, '2026-10-24', '2026-10-24');
    await logWeight(79, TODAY, TODAY);
    expect(await currentWeightKg(TODAY)).toBe(79.5);
    expect((await weightHistory()).map((w) => w.value)).toEqual([79, 80, 82]);
  });

  it('trend line is a 30-day rolling average per weigh-in', async () => {
    await logWeight(90, '2026-08-01', '2026-08-01');
    await logWeight(82, '2026-10-01', '2026-10-01');
    await logWeight(80, '2026-10-21', '2026-10-21');
    const rows = await weightHistory();
    expect(weightTrend(rows, '2026-08-01')).toEqual([
      { local_date: '2026-08-01', value: 90 },
      { local_date: '2026-10-01', value: 82 }, // 2026-08-01 is more than 30 days earlier
      { local_date: '2026-10-21', value: 81 },
    ]);
    // A chart that starts later still averages over the weigh-ins just before its first day.
    expect(trendDataFrom('2026-10-21')).toBe('2026-09-22');
    expect(weightTrend(rows.filter((r) => r.local_date >= trendDataFrom('2026-10-21')), '2026-10-21')).toEqual([{ local_date: '2026-10-21', value: 81 }]);
  });

  it('new weight recalculates targets that were not hand-edited', async () => {
    await logWeight(80, '2026-10-10', '2026-10-10');
    await saveProfileAndGoal(male, loseHalf, '2026-10-10');
    await logWeight(78, TODAY, TODAY);
    expect(getTargetsForDate(TODAY)).toMatchObject({ protein_g: 156 });
  });

  it('keeps hand-edited targets when weight changes', async () => {
    await logWeight(80, '2026-10-10', '2026-10-10');
    await saveProfileAndGoal(male, loseHalf, '2026-10-10');
    expect(await setOverride('protein_g', 180, '2026-10-10')).toEqual({ ok: true });
    await logWeight(78, TODAY, TODAY);
    expect(getTargetsForDate(TODAY)).toMatchObject({ protein_g: 180 });
  });

  it('past days keep the targets they had', async () => {
    await logWeight(80, '2026-10-10', '2026-10-10');
    await saveProfileAndGoal(male, loseHalf, '2026-10-20');
    const before = getTargetsForDate('2026-10-20')!;
    await saveProfileAndGoal(male, { kind: 'maintain', rate_kg_per_week: 0 }, TODAY);
    expect(getTargetsForDate('2026-10-22')).toEqual(before);
    expect(getTargetsForDate(TODAY)!.kcal).toBe(before.kcal + 550);
    expect(getTargetsForDate('2026-10-01')).toBeNull();
  });

  it('asks monthly only when weight moved two weeks of goal rate and something was hand-edited', async () => {
    await logWeight(80, '2026-09-01', '2026-09-01');
    await saveProfileAndGoal(male, loseHalf, '2026-09-01');
    expect(await shouldPromptRecalc(at(TODAY))).toBe(false); // nothing hand-edited
    await setOverride('protein_g', 180, '2026-09-01');
    await logWeight(79.2, TODAY, TODAY);
    expect(await shouldPromptRecalc(at(TODAY))).toBe(false); // 0.8 kg < 2 × 0.5 kg
    await logWeight(78.8, '2026-10-27', '2026-10-27');
    expect(await shouldPromptRecalc(at('2026-10-27'))).toBe(true); // 7-day avg 79.0 → moved 1.0 kg
  });

  it('accepting the prompt recalculates every hand-edited target and waits 30 days before asking again', async () => {
    await logWeight(80, '2026-09-01', '2026-09-01');
    await saveProfileAndGoal(male, loseHalf, '2026-09-01');
    await setOverride('protein_g', 180, '2026-09-01');
    await setOverride('kcal', 2500, '2026-09-01');
    await logWeight(78, TODAY, TODAY);
    expect(await shouldPromptRecalc(at(TODAY))).toBe(true);
    await markPrompted(at(TODAY));
    expect(await shouldPromptRecalc(at('2026-11-20'))).toBe(false);
    await acceptRecalcPrompt(TODAY);
    expect(getSettings().nutrition!.overrides).toEqual({});
    expect(getTargetsForDate(TODAY)).toMatchObject({ protein_g: 156 });
  });

  it('never prompts on a maintain goal', async () => {
    await logWeight(80, '2026-09-01', '2026-09-01');
    await saveProfileAndGoal(male, { kind: 'maintain', rate_kg_per_week: 0 }, '2026-09-01');
    await setOverride('protein_g', 180, '2026-09-01');
    await logWeight(75, TODAY, TODAY);
    expect(await shouldPromptRecalc(at(TODAY))).toBe(false);
  });

  it('minimum still applies to a hand-edited calorie target', async () => {
    await logWeight(50, TODAY, TODAY);
    await saveProfileAndGoal(female, loseHalf, TODAY);
    await setOverride('kcal', 900, TODAY);
    expect(getTargetsForDate(TODAY)!.kcal).toBe(1200);
  });

  it('rejects hand-edited macros that add up to less than the minimum', async () => {
    await logWeight(80, TODAY, TODAY);
    await saveProfileAndGoal(male, loseHalf, TODAY);
    await setOverride('protein_g', 100, TODAY);
    await setOverride('carbs_g', 100, TODAY);
    expect(await setOverride('fat_g', 40, TODAY)).toEqual({ ok: false, kcal: 1160, min: 1500 });
    expect(getSettings().nutrition!.overrides.fat_g).toBeUndefined();
  });

  it('rejects hand-edited macros that do not fit in the calories, and numbers over the limit', async () => {
    await logWeight(80, TODAY, TODAY);
    await saveProfileAndGoal(male, loseHalf, TODAY); // 2,209 kcal
    await setOverride('protein_g', 300, TODAY);
    expect(await setOverride('carbs_g', 400, TODAY)).toEqual({ ok: false, kcal: 2800, max: 2209 });
    await expect(setOverride('kcal', 22_090, TODAY)).rejects.toThrow('above 10000');
    expect(getSettings().nutrition!.overrides).toEqual({ protein_g: 300 });
  });

  it('new calories replace three hand-edited macros', async () => {
    await logWeight(80, TODAY, TODAY);
    await saveProfileAndGoal(male, loseHalf, TODAY);
    await setOverride('protein_g', 180, TODAY);
    await setOverride('carbs_g', 200, TODAY);
    await setOverride('fat_g', 70, TODAY);
    expect(getTargetsForDate(TODAY)!.kcal).toBe(2150);
    expect(await setOverride('kcal', 2000, TODAY)).toEqual({ ok: true });
    expect(getSettings().nutrition!.overrides).toEqual({ kcal: 2000 });
    expect(getTargetsForDate(TODAY)).toEqual({ kcal: 2000, protein_g: 160, fat_g: 56, carbs_g: 214 });
  });

  it('a weigh-in from 3 days back counts in the 7-day average and is stored at 12:00 that day', async () => {
    await logWeight(80, '2026-10-23', TODAY);
    await logWeight(78, TODAY, TODAY);
    expect(await currentWeightKg(TODAY)).toBe(79);
    const rows = await db.getAllAsync<{ local_date: string; measured_at: number }>('SELECT local_date, measured_at FROM body_metrics ORDER BY local_date');
    expect(rows[0]!.measured_at).toBe(at('2026-10-23').getTime());
  });

  it('a weigh-in from last month does not change today’s average', async () => {
    await logWeight(80, TODAY, TODAY);
    await logWeight(90, '2026-09-20', TODAY);
    expect(await currentWeightKg(TODAY)).toBe(80);
  });

  it('moving a weigh-in to another day changes the average', async () => {
    await logWeight(80, TODAY, TODAY);
    await logWeight(70, TODAY, TODAY);
    const [first] = await weightHistory();
    await updateWeight(first!.id, { kg: first!.value, localDate: '2026-09-20' }, TODAY);
    expect(await currentWeightKg(TODAY)).toBe(first!.value === 70 ? 80 : 70);
    expect((await weightHistory()).map((w) => w.local_date)).toContain('2026-09-20');
  });

  it('logging a weight for an earlier day never changes that day’s targets', async () => {
    await logWeight(80, '2026-10-10', '2026-10-10');
    await saveProfileAndGoal(male, loseHalf, '2026-10-10');
    const before = getTargetsForDate('2026-10-15');
    await logWeight(70, '2026-10-15', TODAY);
    expect(getTargetsForDate('2026-10-15')).toEqual(before);
  });

  it('fixing or deleting a weigh-in updates the average and recalculates targets', async () => {
    await logWeight(80, '2026-10-10', '2026-10-10');
    await saveProfileAndGoal(male, loseHalf, '2026-10-10');
    await logWeight(58, TODAY, TODAY); // typo
    const [typo] = await weightHistory();
    await updateWeight(typo!.id, { kg: 78, localDate: TODAY }, TODAY);
    expect(await currentWeightKg(TODAY)).toBe(78);
    expect(getTargetsForDate(TODAY)).toMatchObject({ protein_g: 156 });
    await deleteWeight(typo!.id, TODAY);
    expect((await weightHistory()).map((w) => w.value)).toEqual([80]);
    expect(getTargetsForDate(TODAY)).toMatchObject({ protein_g: 160 });
  });
});

describe('measured maintenance', () => {
  const FIRST = addDaysToKey(TODAY, -28);
  // 9 weigh-ins over 27 days, losing 0.3 kg a week on a straight line.
  const WEIGH_DAYS = [0, 3, 6, 10, 13, 17, 20, 24, 27];
  const kgOn = (offset: number) => 80 - (0.3 / 7) * offset;

  async function logMonth({ kcal = 2400, meals = true } = {}) {
    for (const offset of WEIGH_DAYS) await logWeight(kgOn(offset), addDaysToKey(FIRST, offset), TODAY);
    if (meals) for (let i = 0; i < 28; i++) await quickAdd({ kcal, protein_g: 100, name: null, meal: 'lunch', localDate: addDaysToKey(FIRST, i) });
  }
  const setup = async (goal: typeof loseHalf | { kind: 'maintain'; rate_kg_per_week: 0 } = loseHalf, profile: typeof male | typeof female = male) => {
    await logMonth();
    await saveProfileAndGoal(profile, goal, addDaysToKey(FIRST, 3));
    await recalculateTargets('weight', TODAY); // today's targets on today's average weight
  };

  it('28 days of food and 9 weigh-ins give a result', async () => {
    await setup();
    expect(await maintenanceEstimate(TODAY)).toEqual({ kcal: 2730, avgKcal: 2400, kgPerWeek: expect.closeTo(-0.3, 5) });
  });

  it('gives nothing without body details or a weight', async () => {
    expect(await maintenanceEstimate(TODAY)).toBeNull();
    await logMonth({ meals: false });
    expect(await maintenanceEstimate(TODAY)).toBeNull(); // weights, but no body details
    await freshApp();
    await quickAdd({ kcal: 2000, protein_g: 1, name: null, meal: 'lunch', localDate: FIRST });
    await saveProfileAndGoal(male, loseHalf, TODAY);
    expect(await maintenanceEstimate(TODAY)).toBeNull(); // details, but no weight
  });

  it('using it moves the calorie target by the difference', async () => {
    await setup();
    const before = getTargetsForDate(TODAY)!;
    await adoptMeasuredMaintenance(2730, TODAY);
    const after = getTargetsForDate(TODAY)!;
    expect(getSettings().nutrition!.maintenance_kcal).toBe(2730);
    expect(after.kcal - before.kcal).toBe(2730 - maintenanceKcal(male, (await currentWeightKg(TODAY))!, TODAY));
    expect(after.kcal).toBe(2730 - 550);
  });

  it('hand-edited targets stay', async () => {
    await setup();
    await setOverride('protein_g', 180, TODAY);
    await adoptMeasuredMaintenance(2730, TODAY);
    expect(getTargetsForDate(TODAY)).toMatchObject({ protein_g: 180 });
    expect(getTargetsForDate(TODAY)!.kcal).toBe(2180);
    await setOverride('kcal', 2000, TODAY);
    await adoptMeasuredMaintenance(2900, TODAY);
    expect(getTargetsForDate(TODAY)!.kcal).toBe(2000);
    expect(getSettings().nutrition!.overrides).toMatchObject({ protein_g: 180, kcal: 2000 });
  });

  it('a calorie check on a macro override uses the measured number', async () => {
    await setup();
    await adoptMeasuredMaintenance(2000, TODAY); // target 1,450 → 1,500 minimum
    // With the formula the target would be about 2,190 and 1,600 kcal of macros would fit.
    expect(await setOverride('protein_g', 300, TODAY)).toEqual({ ok: true });
    expect(await setOverride('carbs_g', 100, TODAY)).toEqual({ ok: false, kcal: 1600, max: 1500 });
  });

  it('a lose goal never goes under the minimum', async () => {
    await setup(loseHalf, female);
    await adoptMeasuredMaintenance(1300, TODAY); // 1,300 − 550 = 750
    expect(getTargetsForDate(TODAY)!.kcal).toBe(1200);
  });

  it('back to the formula restores the old target', async () => {
    await setup();
    const before = getTargetsForDate(TODAY)!;
    await adoptMeasuredMaintenance(2730, TODAY);
    await clearMeasuredMaintenance(TODAY);
    expect(getSettings().nutrition!.maintenance_kcal).toBeNull();
    expect(getTargetsForDate(TODAY)).toEqual(before);
  });

  it('keeps the measured number when body details or the goal change', async () => {
    await setup();
    await adoptMeasuredMaintenance(2730, TODAY);
    await saveProfileAndGoal(male, { kind: 'maintain', rate_kg_per_week: 0 }, TODAY);
    expect(getSettings().nutrition!.maintenance_kcal).toBe(2730);
    expect(getTargetsForDate(TODAY)!.kcal).toBe(2730);
  });

  it('deleted food and deleted weigh-ins do not count', async () => {
    await setup();
    const food = await db.getAllAsync<{ id: string }>('SELECT id FROM food_log_entries WHERE deleted_at IS NULL ORDER BY local_date LIMIT 8');
    for (const f of food) await deleteEntry(f.id);
    expect(await maintenanceEstimate(TODAY)).toEqual({ missing: 'days' });

    await freshApp();
    await setup();
    const weights = await weightHistory();
    for (const w of weights.slice(0, 2)) await deleteWeight(w.id, TODAY);
    expect(await maintenanceEstimate(TODAY)).toEqual({ missing: 'weighIns' });
  });

  it('using it never changes the targets of past days', async () => {
    await setup();
    const past = getTargetsForDate(addDaysToKey(TODAY, -10))!;
    await adoptMeasuredMaintenance(2730, TODAY);
    expect(getTargetsForDate(addDaysToKey(TODAY, -10))).toEqual(past);
    expect(getTargetsForDate(TODAY)).not.toEqual(past);
  });

  it('"Use this" survives a weigh-in saved at the same moment', async () => {
    await setup();
    await Promise.all([adoptMeasuredMaintenance(2730, TODAY), logWeight(80, TODAY, TODAY), recalculateTargets('weight', TODAY)]);
    expect(getSettings().nutrition!.maintenance_kcal).toBe(2730);
  });

  it('every answer keeps the next offer away for a while', async () => {
    await setup();
    await adoptMeasuredMaintenance(2730, TODAY);
    expect(getSettings().nutrition!.maintenance_dismissed_at).not.toBeNull();
  });

  it('"Not now" is remembered and changes no target', async () => {
    await setup();
    const before = getTargetsForDate(TODAY);
    await dismissMaintenance(at(TODAY));
    expect(getSettings().nutrition!.maintenance_dismissed_at).toBe(at(TODAY).getTime());
    expect(getTargetsForDate(TODAY)).toEqual(before);
  });
});
