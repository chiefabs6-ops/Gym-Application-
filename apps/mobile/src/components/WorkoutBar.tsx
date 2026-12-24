import { Pressable, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useLiveQuery } from '../db/useLiveQuery';
import { useActiveWorkoutStore } from '../state/activeWorkoutStore';
import { useIntervalRun, useIntervalRunStore } from '../state/intervalRunStore';
import { useRestTimer, useRestTimerStore } from '../state/restTimerStore';
import { colors } from '../theme';
import { ElapsedClock } from './ElapsedClock';
import { WORKOUT_BAR_HEIGHT, barSpokenLabel, barTitle, phaseText, showWorkoutBar } from './workoutBarText';

/**
 * Strip above the tab bar while a workout runs, on every tab except Workout. Each tab has its own, shown only while
 * that tab is open. Only the small text below redraws each second, not the screen.
 */
export function WorkoutBar({ tab }: { tab: string }) {
  const pathname = usePathname();
  const sessionId = useActiveWorkoutStore((s) => s.sessionId);
  const startedAt = useActiveWorkoutStore((s) => s.startedAt);
  const hasInterval = useIntervalRunStore((s) => s.run !== null);
  const hasRest = useRestTimerStore((s) => s.endsAt !== null || s.pausedRemainingMs !== null);
  const { data } = useLiveQuery<{ title: string | null }>(
    `SELECT title FROM workout_sessions WHERE id = ? AND deleted_at IS NULL`,
    [sessionId],
    ['workout_sessions'],
  );
  if (pathname !== `/${tab}` || !showWorkoutBar(sessionId, pathname)) return null;

  const title = data[0]?.title;
  return (
    <Pressable
      onPress={() => router.navigate('/')}
      accessibilityRole="button"
      accessibilityLabel={barSpokenLabel(title)}
      style={{ height: WORKOUT_BAR_HEIGHT }}
      className="flex-row items-center gap-3 border-t border-surface-border bg-surface-raised px-4 active:opacity-70"
    >
      <View className="h-2.5 w-2.5 rounded-full bg-accent" />
      <View className="flex-1 flex-row items-center">
        <Text className="shrink text-sm font-semibold text-ink" numberOfLines={1}>
          {barTitle(title)}
        </Text>
        <Text className="text-sm text-ink-muted"> · </Text>
        {hasInterval ? (
          <IntervalText />
        ) : hasRest ? (
          <RestText />
        ) : (
          <ElapsedClock startedAt={startedAt} className="text-sm tabular-nums text-ink-muted" />
        )}
      </View>
      <ChevronRight size={18} color={colors.muted} />
    </Pressable>
  );
}

function RestText() {
  const { remainingMs, isPaused } = useRestTimer();
  return <Text className="text-sm tabular-nums text-ink-muted">{phaseText('Rest', remainingMs, isPaused)}</Text>;
}

function IntervalText() {
  const view = useIntervalRun();
  if (!view || view.state.done || !view.state.phase) return null;
  const work = view.state.phase.kind === 'work';
  return (
    <Text className="text-sm tabular-nums text-ink-muted">
      {phaseText(work ? 'Work' : 'Rest', view.state.remainingMs, view.run.pausedAt !== null)}
    </Text>
  );
}
