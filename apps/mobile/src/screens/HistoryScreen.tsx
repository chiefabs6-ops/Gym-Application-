import { useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus, Search, X } from 'lucide-react-native';
import { addDaysToKey, toLocalDateKey, weekStartKey } from '@gym/shared';
import { HISTORY_PAGE_SIZE, HISTORY_PAGE_SQL, historySearchSql, namesPreview, WORKOUT_TITLES_SQL, type HistorySession } from '../db/repositories/stats';
import { createPastSession } from '../db/repositories/workouts';
import { matchesName, searchExercises } from '../db/search';
import { useLiveQuery } from '../db/useLiveQuery';
import { useHistoryVersion } from '../hooks/useHistoryVersion';
import { useNextPlanDay } from '../hooks/usePlan';
import { useTodayKey } from '../hooks/useTodayKey';
import { getSessionPRCounts } from '../services/prEngine';
import { getSettings, useUnits } from '../state/settingsStore';
import { saveFailed } from '../state/toastStore';
import { colors } from '../theme';
import { PastWorkoutSheet } from '../components/PastWorkoutSheet';
import { SegmentedControl } from '../components/SegmentedControl';
import { StatsView } from './AnalyticsScreen';
import BodyScreen from './BodyScreen';

type HistoryView = 'workouts' | 'stats' | 'body';
const VIEWS = [
  { value: 'workouts', label: 'Workouts' },
  { value: 'stats', label: 'Stats' },
  { value: 'body', label: 'Body' },
] as const;

/** History tab: finished workouts, Stats (formerly the Analytics tab) and Body (weigh-ins, targets). */
export default function HistoryScreen() {
  const params = useLocalSearchParams<{ view?: string; at?: string }>();
  const [view, setView] = useState<HistoryView>('workouts');
  // The Food tab's "Set up your targets" opens History → Body.
  useEffect(() => {
    if (params.view === 'body' || params.view === 'stats' || params.view === 'workouts') setView(params.view);
  }, [params.view, params.at]);
  /** null = the search box is closed. */
  const [search, setSearch] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <SafeAreaView className="flex-1" edges={['top']}>
      <View className="min-h-[60px] flex-row items-center pl-5 pr-3 pt-3">
        <Text className="flex-1 font-display text-2xl text-ink">History</Text>
        {view === 'workouts' && (
          <>
            <Pressable
              onPress={() => setSearch((s) => (s === null ? '' : null))}
              className="h-12 w-12 items-center justify-center rounded-full active:bg-surface-elevated"
              accessibilityLabel={search === null ? 'Search workouts' : 'Close search'}
            >
              {search === null ? <Search size={20} color={colors.muted} /> : <X size={20} color={colors.muted} />}
            </Pressable>
            <Pressable
              onPress={() => setAdding(true)}
              className="h-12 w-12 items-center justify-center rounded-full active:bg-surface-elevated"
              accessibilityLabel="Log a past workout"
            >
              <Plus size={22} color={colors.muted} />
            </Pressable>
          </>
        )}
      </View>
      <SegmentedControl value={view} options={VIEWS} onChange={setView} className="mx-4 mb-3 mt-1" />
      {view === 'workouts' && search !== null && (
        <View className="mx-4 mb-3 flex-row items-center gap-2 rounded-xl bg-surface-elevated px-3">
          <Search size={16} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            autoFocus
            placeholder="Workout or exercise"
            placeholderTextColor={colors.subtle}
            className="min-h-12 flex-1 text-base text-ink"
            accessibilityLabel="Search workouts"
          />
        </View>
      )}
      {view === 'workouts' && <WorkoutsList search={search?.trim() ?? ''} />}
      {view === 'stats' && <StatsView />}
      {view === 'body' && <BodyScreen />}
      <PastWorkoutSheet
        visible={adding}
        onClose={() => setAdding(false)}
        onCreate={(w) => {
          setAdding(false);
          createPastSession({ ...w, previousSource: getSettings().previous_source })
            .then((id) => router.push({ pathname: '/workout/[id]', params: { id, past: '1' } }))
            .catch(saveFailed);
        }}
      />
    </SafeAreaView>
  );
}

interface Week {
  key: string;
  title: string;
  data: HistorySession[];
}

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Finished workouts grouped by Monday week, newest first; the current week is always shown. */
function WorkoutsList({ search }: { search: string }) {
  const units = useUnits();
  const next = useNextPlanDay();
  // Asks for one more row than shown: the extra one says whether "Load more" is needed.
  const [limit, setLimit] = useState(HISTORY_PAGE_SIZE);
  const filtered = search !== '';
  // Exercises are matched like in the exercise list: words in any order, nicknames, muscle and equipment.
  const { data: exercises } = useLiveQuery<{ id: string; name: string; primary_muscle: string; equipment: string }>(
    'SELECT id, name, primary_muscle, equipment FROM exercise_definitions WHERE deleted_at IS NULL',
    [],
    ['exercise_definitions'],
  );
  const { data: titles } = useLiveQuery<{ title: string }>(WORKOUT_TITLES_SQL, [], ['workout_sessions']);
  const matching = useMemo(() => {
    if (!filtered) return { titles: [], exercises: [] };
    return {
      titles: titles.map((t) => t.title).filter((t) => matchesName(t, search)),
      exercises: searchExercises(exercises, search).map((e) => e.id),
    };
  }, [filtered, titles, exercises, search]);
  const { data: fetched } = useLiveQuery<HistorySession>(
    filtered ? historySearchSql(matching.titles.length, matching.exercises.length) : HISTORY_PAGE_SQL,
    filtered ? [...matching.titles, ...matching.exercises, limit + 1, 0] : [limit + 1, 0],
    ['workout_sessions', 'session_exercises', 'sets', 'exercise_definitions'],
  );
  const hasMore = fetched.length > limit;
  const data = useMemo(() => fetched.slice(0, limit), [fetched, limit]);
  const todayKey = useTodayKey();
  const thisWeek = weekStartKey(todayKey);
  // PR badges recompute after edits to older workouts.
  const version = useHistoryVersion();
  const [prs, setPrs] = useState<Record<string, number>>({});
  const shownIds = data.map((r) => r.id).join(',');
  useEffect(() => {
    let live = true;
    void getSessionPRCounts(shownIds ? shownIds.split(',') : []).then((n) => live && setPrs(n));
    return () => {
      live = false;
    };
  }, [shownIds, version]);

  const weeks = useMemo(() => {
    // The current week always shows, except while searching: then only weeks with a match.
    const out: Week[] = filtered ? [] : [{ key: thisWeek, title: 'This week', data: [] }];
    for (const row of data) {
      const key = weekStartKey(toLocalDateKey(new Date(row.start_time)));
      let week = out[out.length - 1];
      if (!week || week.key !== key) {
        week = { key, title: key === thisWeek ? 'This week' : weekTitle(key), data: [] };
        out.push(week);
      }
      week.data.push(row);
    }
    return out;
  }, [data, thisWeek, filtered]);

  return (
    <SectionList
      sections={weeks}
      keyExtractor={(r) => r.id}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
      ListEmptyComponent={<Text className="pt-10 text-center text-ink-subtle">No workouts match.</Text>}
      ListFooterComponent={
        hasMore ? (
          <Pressable
            onPress={() => setLimit((n) => n + HISTORY_PAGE_SIZE)}
            className="mt-4 h-12 items-center justify-center rounded-xl bg-surface-raised active:opacity-70"
            accessibilityLabel="Load more workouts"
          >
            <Text className="font-semibold text-ink">Load more</Text>
          </Pressable>
        ) : null
      }
      renderSectionHeader={({ section }) => (
        <WeekHeader
          week={section}
          todayKey={todayKey}
          format={(kg) => units.format(kg, 0)}
          emptyHint={next ? `Nothing logged yet. ${next.day.name} is next.` : 'Nothing logged yet.'}
        />
      )}
      renderItem={({ item, index, section }) => (
        <WorkoutRow
          item={item}
          first={index === 0}
          last={index === section.data.length - 1}
          prs={prs[item.id] ?? 0}
          volume={units.format(item.volume_kg, 0)}
          distance={item.distance_m > 0 ? `${units.displayDistance(item.distance_m)} ${units.distanceLabel}` : null}
        />
      )}
    />
  );
}

/** "19–25 Oct", or "28 Sep – 4 Oct" across months. */
function weekTitle(monday: string): string {
  const date = (key: string) => {
    const [y, m, d] = key.split('-').map(Number) as [number, number, number];
    return new Date(y, m - 1, d, 12);
  };
  const a = date(monday);
  const b = date(addDaysToKey(monday, 6));
  const month = (d: Date) => d.toLocaleDateString(undefined, { month: 'short' });
  const year = b.getFullYear() === new Date().getFullYear() ? '' : ` ${b.getFullYear()}`; // old weeks look alike otherwise
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${month(b)}${year}`
    : `${a.getDate()} ${month(a)} – ${b.getDate()} ${month(b)}${year}`;
}

function WeekHeader({
  week,
  todayKey,
  format,
  emptyHint,
}: {
  week: Week;
  todayKey: string;
  format: (kg: number) => string;
  emptyHint: string;
}) {
  const n = week.data.length;
  const trained = new Set(week.data.map((r) => toLocalDateKey(new Date(r.start_time))));
  const volume = week.data.reduce((s, r) => s + r.volume_kg, 0);
  return (
    <View className="mb-2 mt-5 gap-2">
      <View className="flex-row items-end justify-between gap-3 px-1">
        <View className="gap-0.5">
          <Text className="text-base font-semibold text-ink">{week.title}</Text>
          <Text className="text-[13px] text-ink-muted">
            {n === 0 ? 'No workouts yet' : `${n} workout${n === 1 ? '' : 's'} · ${format(volume)}`}
          </Text>
        </View>
        <View className="flex-row gap-1" accessibilityLabel={`${trained.size} training days`}>
          {WEEKDAY_LETTERS.map((letter, i) => {
            const key = addDaysToKey(week.key, i);
            const done = trained.has(key);
            const isToday = key === todayKey;
            const future = key > todayKey;
            return (
              <View key={key} className="w-[18px] items-center gap-1">
                <Text className={`text-[11px] ${isToday ? 'text-ink' : future ? 'text-ink-faint' : 'text-ink-muted'}`}>{letter}</Text>
                <View
                  className={`h-2.5 w-2.5 rounded-full ${
                    done ? 'bg-accent' : isToday ? 'border-2 border-ink' : future ? 'border border-surface-border' : 'bg-surface-border'
                  }`}
                />
              </View>
            );
          })}
        </View>
      </View>
      {n === 0 && (
        <Pressable
          onPress={() => router.navigate('/')}
          className="flex-row items-center gap-3 rounded-[20px] bg-surface-raised p-4 active:opacity-80"
        >
          <Text className="flex-1 text-sm text-ink-muted">{emptyHint}</Text>
          <Text className="text-sm font-semibold text-accent">Start</Text>
        </Pressable>
      )}
    </View>
  );
}

function WorkoutRow({
  item,
  first,
  last,
  prs,
  volume,
  distance,
}: {
  item: HistorySession;
  first: boolean;
  last: boolean;
  prs: number;
  volume: string;
  distance: string | null;
}) {
  const start = new Date(item.start_time);
  const minutes = Math.round((item.end_time - item.start_time) / 60_000);
  const stats = [`${minutes} min`, `${item.sets_done} sets`, item.volume_kg > 0 || !distance ? volume : distance];
  if (item.volume_kg > 0 && distance) stats.push(distance);

  return (
    <Pressable
      onPress={() => router.push(`/workout/${item.id}`)}
      className={`flex-row items-start gap-3.5 bg-surface-raised px-4 py-3 active:bg-surface-elevated ${
        first ? 'rounded-t-[20px] pt-4' : 'border-t border-surface-elevated'
      } ${last ? 'rounded-b-[20px] pb-4' : ''}`}
      accessibilityLabel={`${item.title ?? 'Workout'}, ${start.toDateString()}. Tap for details`}
    >
      <View className="w-[34px] items-center pt-px">
        <Text className="text-xs text-ink-muted">{start.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
        <Text className="text-xl font-semibold leading-6 text-ink">{start.getDate()}</Text>
      </View>
      <View className="flex-1 gap-[3px]">
        <View className="flex-row items-center gap-2">
          <Text className="shrink text-base font-semibold text-ink" numberOfLines={1}>
            {item.title ?? 'Workout'}
          </Text>
          {prs > 0 && (
            <View className="h-5 justify-center rounded-full bg-pr/15 px-2">
              <Text className="text-xs font-semibold text-pr">
                {prs} PR{prs === 1 ? '' : 's'}
              </Text>
            </View>
          )}
        </View>
        {!!item.names && (
          <Text className="text-[13px] text-ink-muted" numberOfLines={1}>
            {namesPreview(item.names)}
          </Text>
        )}
        <Text className="text-[13px] tabular-nums text-ink-subtle">{stats.join(' · ')}</Text>
      </View>
    </Pressable>
  );
}
