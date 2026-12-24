import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { BookOpen, ChevronLeft, ChevronRight, MoreHorizontal, Plus } from 'lucide-react-native';
import {
  MEAL_LABELS,
  MEALS,
  addDaysToKey,
  foodAmountLabel,
  isLateNight,
  sumNutrients,
  toDisplayFoodAmount,
  toLocalDateKey,
  type FoodLogEntryRow,
  type Meal,
} from '@gym/shared';
import { useLiveQuery } from '../db/useLiveQuery';
import { copyEntries, deleteEntry, editableEntry, mealOn, saveMeal, updateEntry, updateQuickAdd, type EditableEntry } from '../db/repositories/food';
import { deleteBatchEntry, updateBatchEntryGrams } from '../db/repositories/recipes';
import { acceptRecalcPrompt, getTargetsForDate, markPrompted, shouldPromptRecalc } from '../db/repositories/body';
import { useFoodUiStore } from '../state/foodUiStore';
import { useSettingsStore } from '../state/settingsStore';
import { saveFailed, showToast } from '../state/toastStore';
import { colors } from '../theme';
import { ConfirmSheet, type ConfirmRequest } from '../components/ConfirmSheet';
import { SegmentedControl } from '../components/SegmentedControl';
import { ChoiceSheet } from '../components/food/ChoiceSheet';
import { DatePickerSheet } from '../components/food/DatePickerSheet';
import { DiarySummaryCard } from '../components/food/DiarySummaryCard';
import { CopyEntriesSheet, SaveMealSheet, type PickableEntry } from '../components/food/EntryPickerSheets';
import { PortionSheet } from '../components/food/PortionSheet';
import { QuickAddSheet } from '../components/food/QuickAddSheet';
import { SameAsYesterdayRow } from '../components/food/SameAsYesterdayRow';
import { BackupReminder } from '../components/BackupReminder';
import { formatDayKey } from '../components/food/dayLabel';

const n0 = (v: number | null) => (v === null ? '–' : String(Math.round(v)));

/** Food tab (spec §5.1): date row, summary card, meal tabs, the selected meal's entries. */
export default function FoodScreen() {
  const unit = useSettingsStore((s) => s.unit);
  const nutrition = useSettingsStore((s) => s.nutrition); // re-render when targets change
  const meal = useFoodUiStore((s) => s.lastMeal);
  const setMeal = useFoodUiStore((s) => s.setLastMeal);
  const setLateNightChoice = useFoodUiStore((s) => s.setLateNightChoice);

  const [date, setDateState] = useState(() => toLocalDateKey(new Date()));
  // The day the app last set the date to, while the user hasn't picked another day (null = user picked one). Once
  // it isn't the calendar day any more, the diary moves on to today.
  const followedToday = useRef<string | null>(toLocalDateKey(new Date()));
  const setDate = useCallback((d: string) => {
    followedToday.current = d === toLocalDateKey(new Date()) ? d : null;
    setDateState(d);
  }, []);
  /** Overnight: if the date was "today" when set and the calendar day has changed, move to the new today. */
  const rollToToday = useCallback(() => {
    const today = toLocalDateKey(new Date());
    if (followedToday.current !== null && followedToday.current !== today) {
      followedToday.current = today;
      setDateState(today);
    }
  }, []);
  const [picking, setPicking] = useState(false);
  const [askLateNight, setAskLateNight] = useState(false);
  const [askRecalc, setAskRecalc] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copy, setCopy] = useState<null | 'meal' | 'items'>(null);
  const [savingMeal, setSavingMeal] = useState(false);
  const [editing, setEditing] = useState<EditableEntry | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  // 00:00–02:59: ask once per visit whether this visit logs to yesterday or today (spec §5.7). The answer holds while
  // adding food (add / scan / form screens) and is cleared when the app goes to the background or the window ends.
  const startVisit = useCallback(() => {
    const ui = useFoodUiStore.getState();
    if (isLateNight(new Date())) {
      if (ui.lateNightChoice === null) setAskLateNight(true);
      return;
    }
    setAskLateNight(false);
    ui.setLateNightChoice(null);
    rollToToday();
  }, [rollToToday]);
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      startVisit();
      if (!isLateNight(new Date())) void shouldPromptRecalc(new Date()).then(setAskRecalc);
      return () => {
        focused.current = false;
      };
    }, [startVisit]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') useFoodUiStore.getState().setLateNightChoice(null);
      // Coming back to this screen is a new visit; from another screen, the focus effect above handles it.
      else if (state === 'active' && focused.current) startVisit();
    });
    return () => sub.remove();
  }, [startVisit]);

  const { data: entries } = useLiveQuery<FoodLogEntryRow>(
    `SELECT * FROM food_log_entries WHERE local_date = ? AND deleted_at IS NULL ORDER BY logged_at, rowid`,
    [date],
    ['food_log_entries'],
  );
  const totals = useMemo(() => sumNutrients(entries), [entries]);
  const byMeal = useMemo(() => {
    const m = new Map<Meal, FoodLogEntryRow[]>(MEALS.map((k) => [k, []]));
    for (const e of entries) m.get(e.meal)!.push(e);
    return m;
  }, [entries]);
  const mealEntries = useMemo(() => byMeal.get(meal) ?? [], [byMeal, meal]);
  const mealTotals = sumNutrients(mealEntries);
  // "Same as yesterday": only in an empty meal, when the day before has food in it. Re-read when entries change.
  const [yesterday, setYesterday] = useState<{ ids: string[]; names: string; kcal: number } | null>(null);
  const mealIsEmpty = mealEntries.length === 0;
  useEffect(() => {
    setYesterday(null); // never copy a row that belongs to another day or meal
    if (!mealIsEmpty) return;
    let stale = false;
    void mealOn(addDaysToKey(date, -1), meal).then((m) => !stale && setYesterday(m));
    return () => {
      stale = true;
    };
  }, [date, meal, mealIsEmpty, entries]);
  const copyYesterday = () => {
    if (!yesterday) return;
    setYesterday(null); // the row goes at once, so a double tap can't copy the meal twice
    void copyEntries(yesterday.ids, { localDate: date, meal })
      .then((ids) =>
        showToast({
          message: `Copied ${MEAL_LABELS[meal].toLowerCase()} from yesterday`,
          actionLabel: 'Undo',
          onAction: () => void Promise.all(ids.map(deleteEntry)).catch(saveFailed),
        }),
      )
      .catch(saveFailed);
  };
  const targets = getTargetsForDate(date);
  const pickable: PickableEntry[] = useMemo(
    () => mealEntries.map((e) => ({ id: e.id, name: e.name, saveable: e.kind === 'food' || e.kind === 'builtin' })),
    [mealEntries],
  );

  const amountText = (e: FoodLogEntryRow) => {
    if (e.kind === 'quick' || e.grams === null || e.servings === null) return 'Quick add';
    if (e.serving_label === 'g' || e.serving_label === 'ml') {
      const value = e.serving_label === 'g' ? toDisplayFoodAmount(e.grams, unit) : e.grams;
      return `${Number(value.toFixed(1))} ${e.serving_label === 'g' ? foodAmountLabel(unit) : 'ml'}`;
    }
    return e.servings === 1 ? e.serving_label! : `${Number(e.servings.toFixed(2))} × ${e.serving_label}`;
  };

  const askDelete = (e: FoodLogEntryRow) =>
    setConfirm({
      title: `Delete ${e.name}?`,
      message: 'It will be removed from this day.',
      confirmLabel: 'Delete',
      tone: 'destructive',
      onConfirm: () => {
        setEditing(null);
        void (e.batch_id ? deleteBatchEntry(e.id) : deleteEntry(e.id)).catch(saveFailed);
      },
    });

  return (
    <SafeAreaView className="flex-1" edges={['top']}>
      <View className="flex-row items-center justify-between px-4 pt-4">
        <Text className="font-display text-2xl text-ink">Food</Text>
        <Pressable onPress={() => router.push('/food/my-foods')} className="flex-row items-center gap-1.5 rounded-lg border border-surface-border px-3 py-1.5 active:opacity-70">
          <BookOpen size={16} color={colors.ink} />
          <Text className="text-sm font-semibold text-ink">My foods</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }}>
        <View className="flex-row items-center justify-between">
          <Pressable onPress={() => setDate(addDaysToKey(date, -1))} hitSlop={10} className="p-1" accessibilityLabel="Previous day">
            <ChevronLeft size={22} color={colors.ink} />
          </Pressable>
          <Pressable onPress={() => setPicking(true)} accessibilityLabel="Pick a day">
            <Text className="text-base font-semibold text-ink">{formatDayKey(date)}</Text>
          </Pressable>
          <Pressable onPress={() => setDate(addDaysToKey(date, 1))} hitSlop={10} className="p-1" accessibilityLabel="Next day">
            <ChevronRight size={22} color={colors.ink} />
          </Pressable>
        </View>

        <BackupReminder />

        <DiarySummaryCard totals={totals} targets={targets} hasProfile={nutrition !== null} onSetUp={() => router.navigate({ pathname: '/history', params: { view: 'body', at: String(Date.now()) } })} />

        <SegmentedControl
          value={meal}
          options={MEALS.map((m) => ({ value: m, label: MEAL_LABELS[m], detail: n0(sumNutrients(byMeal.get(m) ?? []).kcal) }))}
          onChange={setMeal}
        />

        <View className="rounded-card bg-surface-raised border border-surface-border border-t-surface-highlight">
          <View className="flex-row items-center gap-2 pb-2 pl-4 pr-3 pt-2.5">
            <Text className="flex-1 font-semibold text-ink" numberOfLines={1}>
              {MEAL_LABELS[meal]}
              {'  '}
              <Text className="text-xs font-normal tabular-nums text-ink-muted">
                {n0(mealTotals.kcal)} kcal · <Text className="text-macro-protein">{n0(mealTotals.protein_g)} g protein</Text>
              </Text>
            </Text>
            {mealEntries.length > 0 && (
              <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} className="px-1.5" accessibilityLabel={`${MEAL_LABELS[meal]} options`}>
                <MoreHorizontal size={20} color={colors.muted} />
              </Pressable>
            )}
            <Pressable
              onPress={() => router.push({ pathname: '/food/add', params: { meal, date } })}
              className="h-9 w-9 items-center justify-center rounded-full bg-accent-soft active:opacity-70"
              accessibilityLabel={`Add food to ${MEAL_LABELS[meal]}`}
            >
              <Plus size={16} color={colors.accent} strokeWidth={2.5} />
            </Pressable>
          </View>
          {mealIsEmpty && yesterday && <SameAsYesterdayRow names={yesterday.names} kcal={yesterday.kcal} onCopy={copyYesterday} />}
          {mealEntries.map((e) => (
            <Pressable
              key={e.id}
              onPress={() => void editableEntry(e.id).then(setEditing)}
              className="flex-row items-center border-t border-surface-border px-4 py-3 active:bg-surface-elevated"
            >
              <View className="flex-1 pr-3">
                <Text className="text-ink" numberOfLines={1}>
                  {e.name}
                </Text>
                <Text className="text-xs text-ink-subtle">
                  {amountText(e)} · <Text className="text-macro-protein">{n0(e.protein_g)} g protein</Text>
                </Text>
              </View>
              <Text className="tabular-nums text-ink">{n0(e.kcal)}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <DatePickerSheet visible={picking} value={date} onPick={setDate} onClose={() => setPicking(false)} />

      <ChoiceSheet
        visible={askLateNight}
        title="Add food to which day?"
        message="It's after midnight. Food you log now can count towards yesterday or today."
        dismissable={false}
        onClose={() => setAskLateNight(false)}
        choices={[
          { label: `Yesterday (${formatDayKey(addDaysToKey(toLocalDateKey(new Date()), -1))})`, tone: 'primary', onPress: () => {
            const yesterday = addDaysToKey(toLocalDateKey(new Date()), -1);
            setLateNightChoice('yesterday');
            followedToday.current = yesterday; // set by the app, not browsed to: moves on in the morning
            setDateState(yesterday);
          } },
          { label: 'Today', onPress: () => {
            setLateNightChoice('today');
            setDate(toLocalDateKey(new Date()));
          } },
        ]}
      />

      <ChoiceSheet
        visible={askRecalc}
        title="Recalculate your targets?"
        message="Your weight has changed since your targets were set. Recalculate your edited targets?"
        onClose={() => {
          setAskRecalc(false);
          // Swiping it away counts as "keep mine": asked at most once a month, not on every visit.
          void markPrompted(new Date()).catch(saveFailed);
        }}
        choices={[
          { label: 'Recalculate', tone: 'primary', onPress: () => void acceptRecalcPrompt().catch(saveFailed) },
          { label: 'Keep mine', onPress: () => undefined },
        ]}
      />

      <ChoiceSheet
        visible={menuOpen}
        title={MEAL_LABELS[meal]}
        onClose={() => setMenuOpen(false)}
        choices={[
          { label: 'Save as meal', onPress: () => setSavingMeal(true) },
          { label: 'Copy to another day', onPress: () => setCopy('meal') },
          { label: 'Copy selected items', onPress: () => setCopy('items') },
        ]}
      />

      <CopyEntriesSheet
        visible={copy !== null}
        entries={pickable}
        pickItems={copy === 'items'}
        fromDate={date}
        fromMeal={meal}
        onCopy={(ids, to) => {
          void copyEntries(ids, to)
            .then(() => showToast({ message: `Copied ${ids.length} ${ids.length === 1 ? 'item' : 'items'} to ${formatDayKey(to.localDate)}` }))
            .catch(saveFailed);
        }}
        onClose={() => setCopy(null)}
      />

      <SaveMealSheet
        visible={savingMeal}
        entries={pickable}
        defaultName={`${MEAL_LABELS[meal]} ${formatDayKey(date)}`}
        onSave={(name, ids) => void saveMeal(name, ids).then(() => showToast({ message: `Saved "${name}"` })).catch(saveFailed)}
        onClose={() => setSavingMeal(false)}
      />

      <PortionSheet
        visible={editing?.kind === 'food'}
        food={editing?.kind === 'food' ? editing.food : null}
        initial={editing?.kind === 'food' ? editing.initial : undefined}
        defaultMeal={meal}
        mode="edit"
        gramsOnly={editing?.kind === 'food' && editing.gramsOnly}
        maxGrams={editing?.kind === 'food' ? editing.maxGrams : undefined}
        onSubmit={({ serving, servings, meal: m }) => {
          if (editing?.kind !== 'food') return;
          const e = editing.entry;
          const saving = e.batch_id
            ? updateBatchEntryGrams(e.id, serving.grams * servings, { meal: m })
            : updateEntry(e.id, { serving, servings, meal: m, per100: editing.food.per100 });
          void saving.catch(saveFailed);
        }}
        onDelete={() => editing && askDelete(editing.entry)}
        onClose={() => setEditing(null)}
      />

      <QuickAddSheet
        visible={editing?.kind === 'quick'}
        initial={editing?.kind === 'quick' ? editing.quick : undefined}
        defaultMeal={meal}
        onSubmit={(v) => editing && void updateQuickAdd(editing.entry.id, v).catch(saveFailed)}
        onDelete={() => editing && askDelete(editing.entry)}
        onClose={() => setEditing(null)}
      />

      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
    </SafeAreaView>
  );
}
