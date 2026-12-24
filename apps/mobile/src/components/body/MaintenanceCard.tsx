import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MAINTENANCE_WINDOW_DAYS, addDaysToKey, type MaintenanceResult } from '@gym/shared';
import { useLiveQuery } from '../../db/useLiveQuery';
import { adoptMeasuredMaintenance, dismissMaintenance, maintenanceEstimate } from '../../db/repositories/body';
import { saveFailed } from '../../state/toastStore';
import { useSettingsStore, useUnits } from '../../state/settingsStore';

/** A new measured number is only offered when it differs this much from the one in use. */
const OFFER_MIN_DIFF_KCAL = 50;
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
/** Under this a week the weight did not move. */
const STEADY_KG_PER_WEEK = 0.05;

/**
 * The measured maintenance for the last 28 days. Worked out when `todayKey` changes and when food or weigh-ins in
 * the window change, not on every render. `loggedDays` counts days with any food logged.
 */
export function useMaintenanceEstimate(todayKey: string): { result: MaintenanceResult | null; loggedDays: number } {
  const profile = useSettingsStore((s) => s.nutrition?.profile);
  const from = addDaysToKey(todayKey, -MAINTENANCE_WINDOW_DAYS);
  const { data: food } = useLiveQuery<{ days: number; n: number; k: number }>(
    `SELECT COUNT(DISTINCT local_date) AS days, COUNT(*) AS n, COALESCE(SUM(kcal), 0) AS k FROM food_log_entries
     WHERE deleted_at IS NULL AND local_date >= ? AND local_date < ?`,
    [from, todayKey],
    ['food_log_entries'],
  );
  const { data: weights } = useLiveQuery<{ n: number; s: number }>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(value), 0) AS s FROM body_metrics
     WHERE deleted_at IS NULL AND metric = 'weight' AND local_date >= ? AND local_date < ?`,
    [from, todayKey],
    ['body_metrics'],
  );
  const [result, setResult] = useState<MaintenanceResult | null>(null);
  const foodKey = food[0] ? `${food[0].n}:${food[0].k}` : '';
  const weightKey = weights[0] ? `${weights[0].n}:${weights[0].s}` : '';
  useEffect(() => {
    let cancelled = false;
    void maintenanceEstimate(todayKey)
      .then((r) => !cancelled && setResult(r))
      .catch(() => !cancelled && setResult(null));
    return () => {
      cancelled = true;
    };
  }, [todayKey, foodKey, weightKey, profile]);
  return { result, loggedDays: food[0]?.days ?? 0 };
}

/** The measured number when it is worth offering: a result, 50 kcal or more from the one in use, not dismissed lately. */
export function maintenanceOffer(
  result: MaintenanceResult | null,
  inUseKcal: number,
  dismissedAt: number | null,
  now: number,
): Extract<MaintenanceResult, { kcal: number }> | null {
  if (!result || !('kcal' in result)) return null;
  if (dismissedAt !== null && now - dismissedAt < DISMISS_MS) return null;
  return Math.abs(result.kcal - inUseKcal) >= OFFER_MIN_DIFF_KCAL ? result : null;
}

/** Offers the measured maintenance. It never changes anything until "Use this" is tapped. */
export function MaintenanceCard({ result, inUseKcal }: { result: MaintenanceResult | null; inUseKcal: number }) {
  const units = useUnits();
  const dismissedAt = useSettingsStore((s) => s.nutrition?.maintenance_dismissed_at ?? null);
  const offer = maintenanceOffer(result, inUseKcal, dismissedAt, Date.now());
  if (!offer) return null;

  const steady = Math.abs(offer.kgPerWeek) < STEADY_KG_PER_WEEK;
  const change = steady ? 'kept your weight' : `${offer.kgPerWeek < 0 ? 'lost' : 'gained'} ${units.format(Math.abs(offer.kgPerWeek), 1)} a week`;

  return (
    <View className="gap-3.5 rounded-[20px] border border-surface-border border-t-surface-highlight bg-surface-raised px-5 py-[18px]">
      <Text className="text-base font-semibold text-ink">Measured maintenance</Text>
      <Text className="text-[15px] leading-[22px] text-ink">
        You ate about {offer.avgKcal.toLocaleString()} and {change}. Your maintenance is about {offer.kcal.toLocaleString()} kcal.
      </Text>
      <View className="flex-row items-center gap-3">
        <Pressable
          onPress={() => void adoptMeasuredMaintenance(offer.kcal).catch(saveFailed)}
          accessibilityRole="button"
          className="h-[48px] flex-1 items-center justify-center rounded-full bg-accent active:opacity-80"
        >
          <Text className="text-base font-bold text-surface">Use this</Text>
        </Pressable>
        <Pressable
          onPress={() => void dismissMaintenance(new Date()).catch(saveFailed)}
          accessibilityRole="button"
          className="h-[48px] flex-1 items-center justify-center rounded-full border border-surface-border active:bg-surface-elevated"
        >
          <Text className="text-base text-ink">Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}
