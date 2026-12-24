import {
  MIN_KCAL,
  TARGET_MAX,
  addDaysToKey,
  calculateTargets,
  checkMacroOverrides,
  estimateMaintenance,
  maintenanceKcal,
  MAINTENANCE_WINDOW_DAYS,
  resolveTargets,
  toLocalDateKey,
  type BodyProfile,
  type Goal,
  type MaintenanceResult,
  type NutritionSettings,
  type OverrideCheck,
  type TargetOverrides,
  type Targets,
} from '@gym/shared';
import { db } from '../client';
import { createRecord, deleteRecord, updateRecord } from '../mutate';
import { getSettings } from '../../state/settingsStore';
import { getUserId } from './user';

/**
 * Bodyweight and calorie/macro targets (ROADMAP 2.15, spec §8). Targets live in `users.preferences.nutrition`
 * with a dated history so past days keep the targets they had. Targets use the 7-day average weight; hand-edited
 * targets are kept when weight changes, and a monthly prompt offers to recalculate them.
 */

const AVERAGE_DAYS = 7;
const TREND_DAYS = 30;
const PROMPT_EVERY_MS = 30 * 24 * 60 * 60 * 1000;
const today = () => toLocalDateKey(new Date());

type Reason = 'weight' | 'profile' | 'override' | 'prompt' | 'maintenance';

const saveNutrition = (nutrition: NutritionSettings) => getSettings().update({ nutrition });

/** Now for today; midday on that day for another day, so it sorts sensibly whatever the time zone. */
const measuredAtFor = (localDate: string, todayKey: string) => (localDate === todayKey ? Date.now() : new Date(`${localDate}T12:00:00`).getTime());

export async function logWeight(kg: number, localDate: string, todayKey: string = today()): Promise<void> {
  await createRecord('body_metrics', { user_id: await getUserId(), local_date: localDate, measured_at: measuredAtFor(localDate, todayKey), metric: 'weight', value: kg });
  await recalculateTargets('weight', todayKey);
}

/** Fix a mistyped weigh-in or move it to another day; the average and targets update. */
export async function updateWeight(id: string, change: { kg: number; localDate: string }, todayKey: string = today()): Promise<void> {
  const old = await db.getFirstAsync<{ local_date: string }>('SELECT local_date FROM body_metrics WHERE id = ? AND deleted_at IS NULL', [id]);
  const moved = old?.local_date !== change.localDate;
  await updateRecord('body_metrics', id, {
    value: change.kg,
    ...(moved ? { local_date: change.localDate, measured_at: measuredAtFor(change.localDate, todayKey) } : {}),
  });
  await recalculateTargets('weight', todayKey);
}

export async function deleteWeight(id: string, todayKey: string = today()): Promise<void> {
  await deleteRecord('body_metrics', id);
  await recalculateTargets('weight', todayKey);
}

/** Mean of weigh-ins in the last 7 days (incl. today), else the latest weigh-in; null if none. */
export async function currentWeightKg(todayKey: string = today()): Promise<number | null> {
  const avg = await db.getFirstAsync<{ v: number | null }>(
    `SELECT AVG(value) AS v FROM body_metrics
     WHERE deleted_at IS NULL AND metric = 'weight' AND local_date > ? AND local_date <= ?`,
    [addDaysToKey(todayKey, -AVERAGE_DAYS), todayKey],
  );
  if (avg?.v != null) return avg.v;
  const latest = await db.getFirstAsync<{ value: number }>(
    `SELECT value FROM body_metrics WHERE deleted_at IS NULL AND metric = 'weight' AND local_date <= ?
     ORDER BY local_date DESC, measured_at DESC LIMIT 1`,
    [todayKey],
  );
  return latest?.value ?? null;
}

export async function weightHistory(limit = 100): Promise<{ id: string; local_date: string; value: number }[]> {
  return db.getAllAsync(
    `SELECT id, local_date, value FROM body_metrics WHERE deleted_at IS NULL AND metric = 'weight'
     ORDER BY local_date DESC, measured_at DESC LIMIT ?`,
    [limit],
  );
}

/** The first day of weigh-ins needed for a trend that starts at `fromKey`. */
export const trendDataFrom = (fromKey: string) => addDaysToKey(fromKey, -(TREND_DAYS - 1));

/**
 * One point per weigh-in date from `fromKey`: the average of weigh-ins in the 30 days up to that date. `rows` must
 * start at trendDataFrom(fromKey), or the first points are averaged over a cut-off window.
 */
export function weightTrend(rows: readonly { local_date: string; value: number }[], fromKey: string) {
  const dates = [...new Set(rows.map((r) => r.local_date))].filter((d) => d >= fromKey).sort();
  return dates.map((d) => {
    const from = trendDataFrom(d); // once per day, not per row: a year of weigh-ins has 100,000+ pairs
    const window = rows.filter((r) => r.local_date >= from && r.local_date <= d);
    return { local_date: d, value: window.reduce((s, r) => s + r.value, 0) / window.length };
  });
}

function withHistory(n: NutritionSettings, fromDate: string, targets: Targets): NutritionSettings['history'] {
  return [...n.history.filter((h) => h.from_date !== fromDate), { from_date: fromDate, targets }].sort((a, b) =>
    a.from_date.localeCompare(b.from_date),
  );
}

/** A saved profile before anything else is known. */
const EMPTY = {
  overrides: {},
  history: [],
  last_prompt_at: null,
  weight_at_last_calc: null,
  maintenance_kcal: null,
  maintenance_dismissed_at: null,
} satisfies Partial<NutritionSettings>;

/** Applies a change to the nutrition settings and works the targets out again. Needs a profile, saved or in `change`. */
async function computeAndSave(change: Partial<NutritionSettings>, reason: Reason, todayKey: string): Promise<void> {
  const weight = await currentWeightKg(todayKey);
  // Read after the wait, and only `change` goes on top: something else saved meanwhile (a weigh-in while "Use this"
  // is tapped) is kept.
  const saved = getSettings().nutrition;
  const profile = change.profile ?? saved?.profile;
  const goal = change.goal ?? saved?.goal;
  if (!profile || !goal) return;
  const n: NutritionSettings = { ...EMPTY, ...saved, ...change, profile, goal };
  if (weight === null) {
    await saveNutrition(n);
    return;
  }
  const calculated = calculateTargets(n.profile, n.goal, weight, todayKey, n.maintenance_kcal);
  const targets = resolveTargets(calculated, n.overrides, { sex: n.profile.sex, weight_kg: weight });
  const hasOverrides = Object.keys(n.overrides).length > 0;
  // The prompt's baseline only moves when the hand-edited targets are (re)based on the current weight.
  const keepBaseline = (reason === 'weight' || reason === 'override' || reason === 'maintenance') && hasOverrides && n.weight_at_last_calc !== null;
  await saveNutrition({
    ...n,
    history: withHistory(n, todayKey, targets),
    weight_at_last_calc: keepBaseline ? n.weight_at_last_calc : weight,
  });
}

export async function recalculateTargets(reason: Reason, todayKey: string = today()): Promise<void> {
  if (getSettings().nutrition) await computeAndSave({}, reason, todayKey);
}

export async function saveProfileAndGoal(profile: BodyProfile, goal: Goal, todayKey: string = today()): Promise<void> {
  // The measured maintenance stays: it is about the body, not the goal.
  await computeAndSave({ profile, goal }, 'profile', todayKey);
}

/**
 * Sets (or clears, with null) a hand-edited target. Rejected without saving when the edited macros fall below the
 * minimum or don't fit in the calorie target.
 */
export async function setOverride(key: keyof Targets, value: number | null, todayKey: string = today()): Promise<OverrideCheck> {
  if (value !== null && value > TARGET_MAX[key]) throw new Error(`${key} target ${value} is above ${TARGET_MAX[key]}`);
  if (!getSettings().nutrition) return { ok: true };
  const weight = await currentWeightKg(todayKey);
  const n = getSettings().nutrition;
  if (!n) return { ok: true };
  let overrides: TargetOverrides = { ...n.overrides };
  if (value === null) delete overrides[key];
  // Typing new calories over three hand-edited macros: calories would only follow those, so the macros are
  // worked out again from the new number (spec §8.2).
  else if (key === 'kcal' && overrides.protein_g !== undefined && overrides.carbs_g !== undefined && overrides.fat_g !== undefined)
    overrides = { kcal: value };
  else overrides[key] = value;
  if (value !== null) {
    const kcalTarget =
      overrides.kcal !== undefined
        ? Math.max(MIN_KCAL[n.profile.sex], overrides.kcal)
        : weight !== null
          ? calculateTargets(n.profile, n.goal, weight, todayKey, n.maintenance_kcal).kcal
          : undefined;
    const check = checkMacroOverrides(overrides, n.profile.sex, kcalTarget);
    if (!check.ok) return check;
  }
  await computeAndSave({ overrides }, 'override', todayKey);
  return { ok: true };
}

/** Targets in effect on a day (latest history entry on or before it); null before targets were set up. */
export function getTargetsForDate(localDate: string): Targets | null {
  const history = getSettings().nutrition?.history ?? [];
  let found: Targets | null = null;
  for (const h of history) if (h.from_date <= localDate) found = h.targets;
  return found;
}

/**
 * Monthly prompt: not on a maintain goal; only with hand-edited targets; weight moved at least two weeks of the goal
 * rate since the targets were last based on it; at most once every 30 days.
 */
export async function shouldPromptRecalc(now: Date): Promise<boolean> {
  const n = getSettings().nutrition;
  if (!n || n.goal.kind === 'maintain' || n.goal.rate_kg_per_week <= 0) return false;
  if (Object.keys(n.overrides).length === 0 || n.weight_at_last_calc === null) return false;
  if (n.last_prompt_at !== null && now.getTime() - n.last_prompt_at < PROMPT_EVERY_MS) return false;
  const weight = await currentWeightKg(toLocalDateKey(now));
  if (weight === null) return false;
  return Math.abs(weight - n.weight_at_last_calc) >= n.goal.rate_kg_per_week * 2 - 1e-9;
}

export async function markPrompted(now: Date): Promise<void> {
  const n = getSettings().nutrition;
  if (n) await saveNutrition({ ...n, last_prompt_at: now.getTime() });
}

/** "Recalculate": every hand-edited target goes back to the calculated value. */
export async function acceptRecalcPrompt(todayKey: string = today()): Promise<void> {
  if (getSettings().nutrition) await computeAndSave({ overrides: {} }, 'prompt', todayKey);
}

/**
 * Real maintenance from the last 28 days (without today): calories eaten per day and the weigh-ins, against the
 * formula's number. Null when body details or a weight are missing. It changes nothing by itself: see adoptMeasuredMaintenance.
 */
export async function maintenanceEstimate(todayKey: string = today()): Promise<MaintenanceResult | null> {
  const n = getSettings().nutrition;
  const weight = await currentWeightKg(todayKey);
  if (!n || weight === null) return null;
  const from = addDaysToKey(todayKey, -MAINTENANCE_WINDOW_DAYS);
  const days = await db.getAllAsync<{ local_date: string; kcal: number }>(
    `SELECT local_date, SUM(kcal) AS kcal FROM food_log_entries
     WHERE deleted_at IS NULL AND local_date >= ? AND local_date < ? GROUP BY local_date`,
    [from, todayKey],
  );
  const weighIns = await db.getAllAsync<{ local_date: string; value: number }>(
    `SELECT local_date, value FROM body_metrics
     WHERE deleted_at IS NULL AND metric = 'weight' AND local_date >= ? AND local_date < ?`,
    [from, todayKey],
  );
  return estimateMaintenance({ days, weighIns, todayKey, formulaKcal: maintenanceKcal(n.profile, weight, todayKey) });
}

/**
 * "Use this": targets are worked out from the measured number. Hand-edited targets and the minimum calories stay. Like
 * every answer to the offer, it keeps a next offer away for a while: the number moves a little every day.
 */
export async function adoptMeasuredMaintenance(kcal: number, todayKey: string = today()): Promise<void> {
  if (getSettings().nutrition) await computeAndSave({ maintenance_kcal: kcal, maintenance_dismissed_at: Date.now() }, 'maintenance', todayKey);
}

/** "Back to the formula". */
export async function clearMeasuredMaintenance(todayKey: string = today()): Promise<void> {
  if (getSettings().nutrition) await computeAndSave({ maintenance_kcal: null, maintenance_dismissed_at: Date.now() }, 'maintenance', todayKey);
}

/** "Not now": the measured number is not offered again for a while. */
export async function dismissMaintenance(now: Date): Promise<void> {
  const n = getSettings().nutrition;
  if (n) await saveNutrition({ ...n, maintenance_dismissed_at: now.getTime() });
}
