import { addDaysToKey } from './nutrition';
import { KCAL_PER_KG } from './targets';

/**
 * Real maintenance calories, worked out from what was eaten and how the weight moved in the last 28 days (without
 * today, which isn't finished). The formula's number is only used to spot results that can't be right.
 */
export const MAINTENANCE_WINDOW_DAYS = 28;
export const MAINTENANCE_MIN_DAYS = 21;
export const MAINTENANCE_MIN_WEIGH_INS = 8;
/** First to last weigh-in: a few days say nothing about a trend. */
export const MAINTENANCE_MIN_SPAN_DAYS = 21;
/** A day with less than this, or less than 60% of the person's middle day, wasn't fully logged. */
const FULL_DAY_KCAL = 800;
const FULL_DAY_SHARE = 0.6;
/** Outside 70–140% of the formula, the logging is far more likely to be wrong than the formula. */
const LIKELY = { min: 0.7, max: 1.4 };

export interface MaintenanceEstimate {
  kcal: number;
  avgKcal: number;
  /** Weight change per week on the straight line through the weigh-ins. Losing is negative. */
  kgPerWeek: number;
}
export type MaintenanceResult = MaintenanceEstimate | { missing: 'days' | 'weighIns' | 'unlikely' };

const dayNumber = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const mean = (list: readonly number[]) => list.reduce((s, v) => s + v, 0) / list.length;

function median(list: readonly number[]): number {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Slope of the least-squares line through the points, per unit of x. */
function slope(points: readonly { x: number; y: number }[]): number {
  const mx = mean(points.map((p) => p.x));
  const my = mean(points.map((p) => p.y));
  const top = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const bottom = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return bottom === 0 ? 0 : top / bottom;
}

/** `days`: total calories per day with something logged. */
export function estimateMaintenance(p: {
  days: readonly { local_date: string; kcal: number }[];
  weighIns: readonly { local_date: string; value: number }[];
  todayKey: string;
  formulaKcal: number;
}): MaintenanceResult {
  const from = addDaysToKey(p.todayKey, -MAINTENANCE_WINDOW_DAYS);
  const inWindow = (r: { local_date: string }) => r.local_date >= from && r.local_date < p.todayKey;

  const logged = p.days.filter((d) => inWindow(d) && d.kcal > 0).map((d) => d.kcal);
  const least = logged.length ? Math.max(FULL_DAY_KCAL, FULL_DAY_SHARE * median(logged)) : 0;
  const full = logged.filter((kcal) => kcal >= least);
  if (full.length < MAINTENANCE_MIN_DAYS) return { missing: 'days' };

  // One point per day (the average): seven weigh-ins on one morning are still one day of data.
  const perDay = new Map<string, number[]>();
  for (const w of p.weighIns.filter(inWindow)) perDay.set(w.local_date, [...(perDay.get(w.local_date) ?? []), w.value]);
  const points = [...perDay].map(([key, values]) => ({ x: dayNumber(key), y: mean(values) }));
  const xs = points.map((w) => w.x);
  if (points.length < MAINTENANCE_MIN_WEIGH_INS || Math.max(...xs) - Math.min(...xs) < MAINTENANCE_MIN_SPAN_DAYS) {
    return { missing: 'weighIns' };
  }

  const kgPerDay = slope(points);
  const avg = mean(full);
  const kcal = Math.round((avg - kgPerDay * KCAL_PER_KG) / 10) * 10;
  if (kcal > p.formulaKcal * LIKELY.max || kcal < p.formulaKcal * LIKELY.min) return { missing: 'unlikely' };
  return { kcal, avgKcal: Math.round(avg), kgPerWeek: kgPerDay * 7 };
}
