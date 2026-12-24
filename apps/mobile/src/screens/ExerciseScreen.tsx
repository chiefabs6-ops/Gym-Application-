import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, ChevronRight, Lightbulb } from 'lucide-react-native';
import {
  LOWER_IS_BETTER,
  METERS_PER_MILE,
  PR_LABELS,
  RECORD_KINDS,
  defaultStepKg,
  exerciseRecords,
  exerciseSeries,
  formatDuration,
  formatPace,
  formatSetSummary,
  groupExerciseSessions,
  kgToLb,
  type Equipment,
  type ExerciseSession,
  type ExerciseSetRow,
  type PRKind,
} from '@gym/shared';
import {
  EXERCISE_SETS_SQL,
  EXERCISE_SQL,
  EXERCISE_TABLES,
  type ExerciseInfo,
} from '../db/repositories/exerciseHistory';
import { useLiveQuery } from '../db/useLiveQuery';
import { useTodayKey } from '../hooks/useTodayKey';
import { useSettingsStore, useUnits } from '../state/settingsStore';
import { colors } from '../theme';
import { ExerciseStepSheet } from '../components/ExerciseStepSheet';
import { FormGuideSheet } from '../components/FormGuideSheet';
import { GlowBackground } from '../components/GlowBackground';
import { LineChart } from '../components/LineChart';
import { SegmentedControl } from '../components/SegmentedControl';

type Range = '3m' | '1y' | 'all';
const RANGES = [
  { value: '3m', label: '3 months' },
  { value: '1y', label: '1 year' },
  { value: 'all', label: 'All' },
] as const;

const CARD = 'rounded-[20px] bg-surface-raised border border-surface-border border-t-surface-highlight';

/** Everything about one exercise: a chart of its records, the records with dates, and every past workout. */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = id ?? '';
  const units = useUnits();
  const todayKey = useTodayKey();

  const { data: exercises, loading: loadingExercise } = useLiveQuery<ExerciseInfo>(EXERCISE_SQL, [exerciseId], [
    'exercise_definitions',
  ]);
  // Re-runs when a past workout is edited, deleted or restored.
  const { data: rows, loading: loadingSets } = useLiveQuery<ExerciseSetRow>(EXERCISE_SETS_SQL, [exerciseId], EXERCISE_TABLES);
  const exercise = exercises[0];

  const [kindChoice, setKindChoice] = useState<PRKind | null>(null);
  const [rangeChoice, setRangeChoice] = useState<Range | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [stepOpen, setStepOpen] = useState(false);
  const ownStep = useSettingsStore((s) => s.exercise_step_kg[exerciseId]);

  const sessions = useMemo(() => (exercise ? groupExerciseSessions(rows, exercise.tracking_type) : []), [rows, exercise]);
  const records = useMemo(() => (exercise ? exerciseRecords(sessions, exercise.tracking_type) : []), [sessions, exercise]);
  const since = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number) as [number, number, number];
    return { '3m': new Date(y, m - 4, d).getTime(), '1y': new Date(y - 1, m - 1, d).getTime(), all: null };
  }, [todayKey]);

  if (loadingExercise || loadingSets) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center">
        <GlowBackground />
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }
  if (!exercise) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 px-6">
        <GlowBackground />
        <Text className="text-center text-base text-ink">This exercise no longer exists.</Text>
        <Pressable
          onPress={goBack}
          className="min-h-12 items-center justify-center rounded-xl bg-surface-raised px-6 active:opacity-70"
          accessibilityLabel="Back"
        >
          <Text className="font-semibold text-ink">Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const kinds = RECORD_KINDS[exercise.tracking_type];
  const kind = kindChoice && kinds.includes(kindChoice) ? kindChoice : kinds[0]!;
  const recent = sessions.some((s) => s.start_time >= since['3m']);
  const range = rangeChoice ?? (recent ? '3m' : 'all');
  const points = exerciseSeries(sessions, kind, since[range]).map((p) => ({ at: p.at, value: toChart(kind, p.value, units.unit) }));
  const format = (v: number) => chartLabel(kind, v, units.unit);
  const hasStep = exercise.tracking_type === 'weight_reps' || exercise.tracking_type === 'weighted_bodyweight';
  const stepKg = ownStep ?? defaultStepKg(exercise.equipment as Equipment, units.unit);

  const stepRow = hasStep && (
    <Pressable
      onPress={() => setStepOpen(true)}
      className={`${CARD} min-h-14 flex-row items-center gap-3 px-4 py-2.5 active:opacity-70`}
      accessibilityRole="button"
      accessibilityLabel={`Weight step, ${units.format(stepKg, 2)}. Tap to change`}
    >
      <View className="flex-1">
        <Text className="text-base font-medium text-ink">Weight step</Text>
        <Text className="text-[13px] text-ink-muted">For “Try a heavier weight” in a workout.</Text>
      </View>
      <Text className="text-base font-semibold tabular-nums text-ink">{units.format(stepKg, 2)}</Text>
      <ChevronRight size={16} color={colors.faint} />
    </Pressable>
  );

  const header = (
    <View className="gap-3.5 pb-3.5">
      <View className="flex-row items-center gap-3 px-1">
        <Pressable
          onPress={goBack}
          className="h-11 w-11 items-center justify-center rounded-xl bg-surface-raised active:opacity-70"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={20} color={colors.ink} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-ink" numberOfLines={2}>
            {exercise.name}
          </Text>
          <Text className="text-sm capitalize text-ink-muted" numberOfLines={1}>
            {[exercise.primary_muscle.replace('_', ' '), exercise.equipment !== 'none' && exercise.equipment].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Pressable
          onPress={() => setFormOpen(true)}
          className="min-h-11 flex-row items-center gap-1.5 rounded-xl bg-surface-raised px-4 active:opacity-70"
          accessibilityLabel={`Form guide for ${exercise.name}`}
        >
          <Lightbulb size={16} color={colors.accent} />
          <Text className="font-semibold text-ink">Form</Text>
        </Pressable>
      </View>


      {sessions.length === 0 ? (
        <>
          <View className={`${CARD} gap-1 p-5`}>
            <Text className="text-base font-semibold text-ink">Not done yet</Text>
            <Text className="text-sm text-ink-muted">
              Finish a workout with this exercise and its records and progress show up here.
            </Text>
          </View>
          {stepRow}
        </>
      ) : (
        <>
          <View className={`${CARD} gap-3 p-4`}>
            {kinds.length > 1 && (
              <SegmentedControl
                value={kind}
                options={kinds.map((k) => ({ value: k, label: PR_LABELS[k] }))}
                onChange={setKindChoice}
              />
            )}
            <SegmentedControl value={range} options={RANGES} onChange={setRangeChoice} />
            <View className="flex-row items-baseline justify-between">
              <Text className="text-base font-semibold text-ink">{PR_LABELS[kind]}</Text>
              <Text className="text-[13px] text-ink-muted">{chartUnit(kind, units)}</Text>
            </View>
            <LineChart
              points={points}
              format={format}
              lowerIsBetter={LOWER_IS_BETTER.has(kind)}
              emptyText={records.some((r) => r.kind === kind) ? 'No workouts in this range.' : 'Nothing to draw yet.'}
            />
          </View>

          {records.length > 0 && <View className={`${CARD} py-1`}>
            <Text className="px-4 pb-1 pt-3 text-base font-semibold text-ink">Records</Text>
            {records.map((r, i) => (
              <Pressable
                key={r.kind}
                onPress={() => router.push(`/workout/${r.session_id}`)}
                className={`min-h-14 flex-row items-center gap-3 px-4 py-2.5 active:opacity-70 ${i === 0 ? '' : 'border-t border-surface-elevated'}`}
                accessibilityRole="button"
                accessibilityLabel={`${PR_LABELS[r.kind]}, ${recordText(r.kind, r.value, units)}, ${fullDay(r.start_time)}. Open workout`}
              >
                <View className="flex-1">
                  <Text className="text-[13px] text-ink-muted">{PR_LABELS[r.kind]}</Text>
                  <Text className="text-base font-semibold tabular-nums text-ink">{recordText(r.kind, r.value, units)}</Text>
                </View>
                <Text className="text-[13px] text-ink-muted">{fullDay(r.start_time)}</Text>
                <ChevronRight size={16} color={colors.faint} />
              </Pressable>
            ))}
          </View>}

          {stepRow}

          <Text className="px-1 pt-1 text-base font-semibold text-ink">
            Workouts <Text className="text-sm font-normal text-ink-muted">{sessions.length}</Text>
          </Text>
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView className="flex-1" edges={['top', 'bottom']}>
      <GlowBackground />
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.session_id}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 }}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        renderItem={({ item }) => <SessionCard session={item} exercise={exercise} />}
        initialNumToRender={10}
        windowSize={7}
      />
      <FormGuideSheet
        target={
          formOpen
            ? { exerciseId: exercise.id, name: exercise.name, primaryMuscle: exercise.primary_muscle, equipment: exercise.equipment }
            : null
        }
        onClose={() => setFormOpen(false)}
      />
      <ExerciseStepSheet exercise={stepOpen ? exercise : null} stepKg={stepKg} onClose={() => setStepOpen(false)} />
    </SafeAreaView>
  );
}

function SessionCard({ session, exercise }: { session: ExerciseSession; exercise: ExerciseInfo }) {
  const units = useUnits();
  const sets = session.sets
    // Reps without a weight have no summary of their own ("60 kg × 8" needs both).
    .map((s) => formatSetSummary(exercise.tracking_type, s, units.unit, true) || (s.reps ? `${s.reps} reps` : ''))
    .filter(Boolean)
    .join('  ·  ');
  return (
    <Pressable
      onPress={() => router.push(`/workout/${session.session_id}`)}
      className={`${CARD} min-h-14 gap-1.5 p-4 active:opacity-70`}
      accessibilityRole="button"
      accessibilityLabel={`${session.title ?? 'Workout'}, ${fullDay(session.start_time)}. Open workout`}
    >
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="shrink text-base font-semibold text-ink" numberOfLines={1}>
          {fullDay(session.start_time)}
        </Text>
        <Text className="shrink text-[13px] text-ink-muted" numberOfLines={1}>
          {session.title ?? 'Workout'}
        </Text>
      </View>
      <Text className="text-sm tabular-nums text-ink-muted">{sets}</Text>
    </Pressable>
  );
}

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/history'));

const fullDay = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

type Units = ReturnType<typeof useUnits>;

/** Stored value → the number the chart draws (the user's unit; time and pace stay in seconds). */
export function toChart(kind: PRKind, value: number, unit: Units['unit']): number {
  switch (kind) {
    case 'e1rm':
    case 'max_weight':
    case 'max_volume':
    case 'min_assist':
      return unit === 'imperial' ? kgToLb(value) : value;
    case 'max_distance':
      return unit === 'imperial' ? value / METERS_PER_MILE : value / 1000;
    default:
      return value;
  }
}

/** A gridline label of a chart value. */
export function chartLabel(kind: PRKind, value: number, unit: Units['unit']): string {
  switch (kind) {
    case 'max_duration':
      return formatDuration(value);
    case 'best_pace':
      return formatPace(value, unit);
    case 'max_distance':
      return String(Number(value.toFixed(2)));
    default:
      return String(Number(value.toFixed(1)));
  }
}

/** What the chart's numbers are in, shown beside its title. */
function chartUnit(kind: PRKind, units: Units): string {
  switch (kind) {
    case 'e1rm':
    case 'max_weight':
    case 'min_assist':
      return units.label;
    case 'max_volume':
      return `${units.label} × reps`;
    case 'max_reps':
      return 'reps';
    case 'max_distance':
      return units.distanceLabel;
    default:
      return '';
  }
}

/** A record's value with its unit. */
export function recordText(kind: PRKind, value: number, units: Units): string {
  switch (kind) {
    case 'e1rm':
    case 'max_weight':
    case 'min_assist':
      return units.format(value);
    case 'max_volume':
      return units.format(value, 0);
    case 'max_reps':
      return `${value} reps`;
    case 'max_duration':
      return formatDuration(value);
    case 'max_distance':
      return `${units.displayDistance(value)} ${units.distanceLabel}`;
    case 'best_pace':
      return formatPace(value, units.unit);
  }
}
