import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Check, Scale, TrendingUp, Trophy } from 'lucide-react-native';
import { PR_LABELS, comparisonText, toLocalDateKey } from '@gym/shared';
import { logWeight } from '../db/repositories/body';
import { sessionSummary, type WorkoutSummary as Summary } from '../db/repositories/summary';
import { useLiveQuery } from '../db/useLiveQuery';
import { useUnits } from '../state/settingsStore';
import { saveFailed } from '../state/toastStore';
import { colors } from '../theme';
import { BottomSheet } from './BottomSheet';
import { LogWeightSheet } from './body/BodySheets';

/**
 * Shown right after a workout is saved, so closing it loses nothing: records first, then each exercise against last
 * time. Less than last time is grey, never red: a light day is no failure.
 */
export function WorkoutSummary({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const units = useUnits();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [weighing, setWeighing] = useState(false);
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    setSummary(null);
    // The workout is saved either way: when the summary can't be made, there is just nothing to show.
    sessionSummary(sessionId)
      .then((s) => live && (s ? setSummary(s) : onClose()))
      .catch(() => live && onClose());
    return () => {
      live = false;
    };
  }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: weighed } = useLiveQuery<{ id: string }>(
    "SELECT id FROM body_metrics WHERE deleted_at IS NULL AND metric = 'weight' AND local_date = ? LIMIT 1",
    [toLocalDateKey(new Date())],
    ['body_metrics'],
  );
  const visible = sessionId !== null && summary !== null;
  // The same exercise twice in a workout (heavy, then back-off) is one exercise.
  const recordExercises = new Set(summary?.prs.map((p) => p.exercise)).size;
  const minutes = summary ? Math.max(1, Math.round((summary.end_time - summary.start_time) / 60_000)) : 0;

  return (
    <>
      <BottomSheet visible={visible} onClose={onClose} className="max-h-[88%] pt-3">
        <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
        {summary && (
          <>
            <View className="mb-3 flex-row items-center gap-3 px-5">
              <View className="h-11 w-11 items-center justify-center rounded-full bg-accent">
                <Check size={22} strokeWidth={3} color={colors.bg} />
              </View>
              <View className="flex-1">
                <Text className="text-xl font-bold text-ink" numberOfLines={1}>
                  {summary.title ?? 'Workout'} saved
                </Text>
                <Text className="text-sm text-ink-muted">
                  {[
                    `${minutes} min`,
                    `${summary.sets} set${summary.sets === 1 ? '' : 's'}`,
                    summary.volume_kg > 0 ? units.format(summary.volume_kg, 0) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>

            <ScrollView className="shrink" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 14 }}>
              {summary.prs.length > 0 && (
                <View className="gap-2.5 rounded-2xl bg-pr/10 p-4">
                  <View className="flex-row items-center gap-2">
                    <Trophy size={18} color={colors.pr} />
                    <Text className="text-base font-bold text-pr">
                      {recordExercises === 1 ? 'New record' : `New records in ${recordExercises} exercises`}
                    </Text>
                  </View>
                  {summary.prs.map((p) => (
                    <View key={p.id}>
                      <Text className="text-[15px] font-medium text-ink">{p.exercise}</Text>
                      <Text className="text-[13px] text-ink-muted">{p.kinds.map((k) => PR_LABELS[k]).join(' · ')}</Text>
                    </View>
                  ))}
                </View>
              )}

              {summary.changes.length > 0 && (
                <View className="gap-1">
                  <Text className="text-base font-semibold text-ink">
                    {summary.sameRoutine ? 'Against last time in this routine' : 'Against last time'}
                  </Text>
                  {summary.changes.map((c) => {
                    const up = c.result.kind === 'up';
                    return (
                      <View key={c.id} className="min-h-11 flex-row items-center gap-3 border-b border-surface-elevated py-2">
                        <Text className="flex-1 text-[15px] text-ink" numberOfLines={2}>
                          {c.exercise}
                        </Text>
                        {up && <TrendingUp size={15} color={colors.accent} />}
                        <Text className={`text-sm tabular-nums ${up ? 'font-semibold text-accent' : 'text-ink-muted'}`}>
                          {c.result.kind === 'new' && summary.sameRoutine ? 'First time here' : comparisonText(c.result, units.unit)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}

              {weighed.length === 0 && (
                <Pressable
                  onPress={() => setWeighing(true)}
                  className="min-h-12 flex-row items-center justify-center gap-2 rounded-xl bg-surface-elevated active:opacity-80"
                >
                  <Scale size={16} color={colors.ink} />
                  <Text className="font-semibold text-ink">Log today’s weight</Text>
                </Pressable>
              )}
            </ScrollView>

            <View className="px-5 pb-8 pt-2">
              <Pressable onPress={onClose} className="h-14 items-center justify-center rounded-xl bg-accent active:opacity-80">
                <Text className="text-base font-bold text-surface">Done</Text>
              </Pressable>
            </View>
          </>
        )}
      </BottomSheet>
      <LogWeightSheet
        visible={visible && weighing}
        unit={units.unit}
        toKg={units.toKg}
        onSave={(kg, date) => void logWeight(kg, date).catch(saveFailed)}
        onClose={() => setWeighing(false)}
      />
    </>
  );
}
