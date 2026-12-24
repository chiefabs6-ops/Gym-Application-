import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { PlusCircle, ScanBarcode, Search, X, Zap } from 'lucide-react-native';
import { MEAL_LABELS, MEALS, type Meal, type Serving } from '@gym/shared';
import { searchLocalFoods, type FoodRef, type LocalFoodHit } from '../db/repositories/builtinFoods';
import { useLiveQuery } from '../db/useLiveQuery';
import {
  deleteEntry,
  findFoodByBarcode,
  frequentFoods,
  lastServing,
  logFood,
  logSavedMeal,
  quickAdd,
  recentFoodHit,
  recentFoods,
  savedMeals,
  type PortionFood,
  type RecentFood,
  type SavedMealSummary,
} from '../db/repositories/food';
import {
  BatchOverdrawError,
  deleteBatchEntry,
  finishBatch,
  logFromBatch,
  logRecipeOneOff,
  openBatches,
  searchRecipes,
  startBatch,
  undoStartBatch,
  type Leftover,
} from '../db/repositories/recipes';
import { useLogDate } from '../hooks/useLogDate';
import { useTodayKey } from '../hooks/useTodayKey';
import { searchProducts, type OffProduct } from '../services/openFoodFacts';
import { useFoodFormDraftStore } from '../state/foodFormDraftStore';
import { saveFailed, showToast } from '../state/toastStore';
import { colors } from '../theme';
import { ConfirmSheet, type ConfirmRequest } from '../components/ConfirmSheet';
import { Dropdown } from '../components/food/Dropdown';
import { FoodSearchRow, SectionTitle } from '../components/food/FoodSearchRow';
import { PortionSheet } from '../components/food/PortionSheet';
import { QuickAddSheet } from '../components/food/QuickAddSheet';
import { RecipeLogSheet, type RecipeLogChoice } from '../components/food/RecipeLogSheet';
import { GlowBackground } from '../components/GlowBackground';

const ONLINE_DELAY_MS = 1000;
const MY_RECIPES_SHOWN = 5;
const n0 = (v: number | null) => (v === null ? '–' : String(Math.round(v)));
const isMeal = (m: unknown): m is Meal => typeof m === 'string' && (MEALS as readonly string[]).includes(m);

type Portion =
  | { kind: 'food'; hit: LocalFoodHit; initial?: { serving: Serving; servings: number } }
  | { kind: 'leftover'; leftover: Leftover };

/** Add food (spec §5.2): recent / saved / leftovers / frequent before typing, then local + Open Food Facts search. */
export default function AddFoodScreen() {
  const params = useLocalSearchParams<{ meal?: string; date?: string }>();
  const [meal, setMeal] = useState<Meal>(isMeal(params.meal) ? params.meal : 'breakfast');
  const date = useLogDate(params.date);
  const today = useTodayKey();

  const [query, setQuery] = useState('');
  const [local, setLocal] = useState<LocalFoodHit[]>([]);
  const [recipes, setRecipes] = useState<{ id: string; name: string }[]>([]);
  const [online, setOnline] = useState<OffProduct[] | 'offline' | 'loading' | null>(null);
  const [recent, setRecent] = useState<RecentFood[]>([]);
  const [frequent, setFrequent] = useState<RecentFood[]>([]);
  const [saved, setSaved] = useState<SavedMealSummary[]>([]);
  const [leftovers, setLeftovers] = useState<Leftover[]>([]);
  const [myRecipes, setMyRecipes] = useState<{ id: string; name: string }[]>([]);
  const [portion, setPortion] = useState<Portion | null>(null);
  const [quick, setQuick] = useState(false);
  const [recipe, setRecipe] = useState<{ id: string; name: string } | null>(null);
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const onlineTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestQuery = useRef(''); // online results only apply while their query is still the one typed
  const insets = useSafeAreaInsets();

  // What this visit has added to the meal: entries logged since the screen opened (Undo removes them again).
  const openedAt = useRef(Date.now()).current;
  const { data: addedNow } = useLiveQuery<{ food_id: string | null; builtin_food_id: string | null; kcal: number; protein_g: number | null }>(
    `SELECT food_id, builtin_food_id, kcal, protein_g FROM food_log_entries
     WHERE local_date = ? AND meal = ? AND deleted_at IS NULL AND logged_at >= ?`,
    [date, meal, openedAt],
    ['food_log_entries'],
  );
  const addedKeys = useMemo(
    () =>
      new Set(
        addedNow.flatMap((e) => [e.food_id ? `food:${e.food_id}` : null, e.builtin_food_id ? `builtin:${e.builtin_food_id}` : null]),
      ),
    [addedNow],
  );
  const isAdded = (ref: FoodRef) => addedKeys.has(`${ref.kind}:${ref.id}`);
  const addedKcal = addedNow.reduce((s, e) => s + e.kcal, 0);
  const addedProtein = addedNow.reduce((s, e) => s + (e.protein_g ?? 0), 0);

  const refreshLists = useCallback(() => {
    // "Recent" means recent now, also when filling in an older day.
    const upTo = date > today ? date : today;
    void recentFoods(meal, upTo).then(setRecent);
    void frequentFoods(upTo).then(setFrequent);
    void savedMeals().then(setSaved);
    void openBatches().then(setLeftovers);
    void searchRecipes('').then(setMyRecipes);
  }, [meal, date, today]);
  useFocusEffect(refreshLists);

  const searchPhone = useCallback((q: string) => {
    void searchLocalFoods(q).then((hits) => latestQuery.current === q && setLocal(hits));
    void searchRecipes(q).then((hits) => latestQuery.current === q && setRecipes(hits));
  }, []);
  // Back from creating or scanning a food: it should be in the results already on screen.
  useFocusEffect(
    useCallback(() => {
      if (latestQuery.current !== '') searchPhone(latestQuery.current);
    }, [searchPhone]),
  );

  // Local results on every keystroke; Open Food Facts after a 1-second pause or on submit (spec §5.2).
  useEffect(() => {
    const q = query.trim();
    latestQuery.current = q;
    if (onlineTimer.current) clearTimeout(onlineTimer.current);
    setOnline(null);
    if (q === '') {
      setLocal([]);
      setRecipes([]);
      return;
    }
    searchPhone(q);
    if (q.length >= 2) onlineTimer.current = setTimeout(() => void runOnline(q), ONLINE_DELAY_MS);
    return () => {
      if (onlineTimer.current) clearTimeout(onlineTimer.current);
    };
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const runOnline = async (q: string) => {
    if (onlineTimer.current) clearTimeout(onlineTimer.current); // search pressed while the debounce is pending
    onlineTimer.current = null;
    latestQuery.current = q;
    setOnline('loading');
    const r = await searchProducts(q);
    if (latestQuery.current === q) setOnline(r);
  };

  /** Toast with Undo. Batch portions undo through deleteBatchEntry so a finished batch reopens. */
  const added = (name: string, ids: string[], remove: (id: string) => Promise<void> = deleteEntry) => {
    refreshLists();
    showToast({ message: `Added ${name}`, actionLabel: 'Undo', onAction: () => void Promise.all(ids.map(remove)).then(refreshLists).catch(saveFailed) });
  };

  const quickLog = async (ref: LocalFoodHit['ref'], name: string, per100: LocalFoodHit['per100'], servings: Serving[], basis: 'g' | 'ml') => {
    const last = await lastServing(ref);
    const amount = last ?? (servings[0] ? { serving: servings[0], servings: 1 } : { serving: { label: basis, grams: 1 }, servings: 100 });
    const id = await logFood({ ref, name, per100, serving: amount.serving, servings: amount.servings, meal, localDate: date });
    added(name, [id]);
  };

  const openOnline = async (p: OffProduct) => {
    // Saved before (scanned, or picked here): log that one, don't make a second copy.
    const mine = p.barcode ? await findFoodByBarcode(p.barcode) : null;
    if (mine) {
      const ref: FoodRef = { kind: 'food', id: mine.id };
      const last = await lastServing(ref);
      const hit = { ref, name: mine.name, brand: mine.brand, per100: mine, servings: mine.servings, basis: mine.basis };
      return setPortion({ kind: 'food', hit, initial: last ?? undefined });
    }
    useFoodFormDraftStore.getState().set(
      { name: p.name, brand: p.brand, barcode: p.barcode || null, basis: p.basis, per100: p.per100, kcalKnown: p.kcalKnown, servings: p.serving ? [p.serving] : [], source: 'open_food_facts' },
      { meal, date },
    );
    router.push({ pathname: '/food/edit', params: { mode: 'check' } });
  };

  const openRecipe = (r: { id: string; name: string }) => {
    setRecipeError(null);
    setRecipe(r);
  };

  const logRecipe = async (choice: RecipeLogChoice) => {
    if (!recipe) return;
    try {
      if (choice.kind === 'oneoff') {
        const id = await logRecipeOneOff({ recipeId: recipe.id, cookedWeightG: choice.cookedWeightG, gramsEaten: choice.portionG, meal, localDate: date });
        added(recipe.name, [id]);
      } else {
        const { batchId, entryId } = await startBatch({ recipeId: recipe.id, cookedWeightG: choice.cookedWeightG, firstPortionG: choice.portionG, meal, localDate: date });
        added(recipe.name, [entryId], () => undoStartBatch(batchId, entryId));
      }
      setRecipe(null);
    } catch (e) {
      setRecipeError(e instanceof BatchOverdrawError ? e.message : 'Couldn’t save. Try again.');
    }
  };

  const portionFood: PortionFood | null =
    portion?.kind === 'food'
      ? { name: portion.hit.name, per100: portion.hit.per100, servings: portion.hit.servings, basis: portion.hit.basis }
      : portion?.kind === 'leftover'
        ? { name: portion.leftover.recipeName, per100: portion.leftover.per100, servings: [], basis: 'g' }
        : null;

  const typing = query.trim() !== '';

  return (
    <SafeAreaView className="flex-1" edges={['top']}>
      <GlowBackground />
      <View className="flex-row items-center gap-3 px-4 pt-3">
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Close">
          <X size={24} color={colors.ink} />
        </Pressable>
        <View className="flex-1">
          <Dropdown label="Meal" value={meal} options={MEALS} format={(m) => MEAL_LABELS[m]} onChange={setMeal} />
        </View>
      </View>

      <View className="mx-4 mt-3 flex-row items-center gap-2 rounded-xl bg-surface-elevated px-3">
        <Search size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => query.trim().length >= 1 && void runOnline(query.trim())}
          placeholder="Search foods or brands"
          placeholderTextColor={colors.subtle}
          returnKeyType="search"
          className="flex-1 py-3 text-base text-ink"
          autoCorrect={false}
        />
        {typing && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
            <X size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>

      <View className="mx-4 mt-3 flex-row gap-2">
        <Action icon={<ScanBarcode size={16} color={colors.ink} />} label="Scan" onPress={() => router.push({ pathname: '/food/scan', params: { meal, date } })} />
        <Action icon={<Zap size={16} color={colors.ink} />} label="Quick add" onPress={() => setQuick(true)} />
        <Action
          icon={<PlusCircle size={16} color={colors.ink} />}
          label="Create"
          onPress={() => {
            useFoodFormDraftStore.getState().set(null, { meal, date });
            router.push({ pathname: '/food/edit', params: { mode: 'new', name: query.trim() } });
          }}
        />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: addedNow.length > 0 ? 120 : 40 }}>
        {!typing && (
          <>
            {leftovers.length > 0 && <SectionTitle title="Leftovers" />}
            {leftovers.map((l) => (
              <FoodSearchRow
                key={l.batchId}
                title={l.recipeName}
                detail={`${n0(l.remainingG)} g left · ${n0(((l.per100.protein_g ?? 0) * l.remainingG) / 100)} g protein`}
                onPress={() => setPortion({ kind: 'leftover', leftover: l })}
                onLongPress={() =>
                  setConfirm({
                    title: 'Mark batch finished?',
                    message: `${l.recipeName} (${n0(l.remainingG)} g left) will no longer show as a leftover.`,
                    confirmLabel: 'Mark finished',
                    onConfirm: () => void finishBatch(l.batchId).then(refreshLists).catch(saveFailed),
                  })
                }
              />
            ))}
            {recent.length > 0 && <SectionTitle title={`Recent at ${MEAL_LABELS[meal].toLowerCase()}`} />}
            {recent.map((r) => (
              <RecentRow key={`${r.ref.kind}:${r.ref.id}`} food={r} added={isAdded(r.ref)} onAdd={() => void logRecent(r).catch(saveFailed)} onPress={() => void openRecent(r)} />
            ))}
            {saved.length > 0 && <SectionTitle title="Saved meals" />}
            {saved.map((m) => (
              <FoodSearchRow
                key={m.id}
                title={m.name}
                detail={`${m.items} ${m.items === 1 ? 'food' : 'foods'} · ${n0(m.kcal)} kcal · ${n0(m.protein_g)} g protein`}
                onPress={() => void logSavedMeal(m.id, meal, date).then((ids) => added(m.name, ids)).catch(saveFailed)}
                onAdd={() => void logSavedMeal(m.id, meal, date).then((ids) => added(m.name, ids)).catch(saveFailed)}
              />
            ))}
            {myRecipes.length > 0 && <SectionTitle title="My recipes" />}
            {myRecipes.slice(0, MY_RECIPES_SHOWN).map((r) => (
              <FoodSearchRow key={`recipe-${r.id}`} title={r.name} detail="Recipe · one-off or batch" onPress={() => openRecipe(r)} />
            ))}
            {myRecipes.length > MY_RECIPES_SHOWN && (
              <FoodSearchRow title="All recipes" detail={`${myRecipes.length} recipes`} onPress={() => router.push({ pathname: '/food/my-foods', params: { tab: 'recipes' } })} />
            )}
            {frequent.length > 0 && <SectionTitle title="Frequent" />}
            {frequent.map((r) => (
              <RecentRow key={`f-${r.ref.kind}:${r.ref.id}`} food={r} added={isAdded(r.ref)} onAdd={() => void logRecent(r).catch(saveFailed)} onPress={() => void openRecent(r)} />
            ))}
            {leftovers.length + recent.length + saved.length + myRecipes.length + frequent.length === 0 && (
              <Text className="px-4 pt-6 text-center text-ink-subtle">Search for a food to get started.</Text>
            )}
          </>
        )}

        {typing && (
          <>
            {recipes.length > 0 && <SectionTitle title="My recipes" />}
            {recipes.map((r) => (
              <FoodSearchRow
                key={r.id}
                title={r.name}
                detail="Recipe · one-off or batch"
                onPress={() => openRecipe(r)}
              />
            ))}
            {local.length > 0 && <SectionTitle title="Foods" />}
            {local.map((h) => (
              <FoodSearchRow
                key={`${h.ref.kind}:${h.ref.id}`}
                title={h.brand ? `${h.name} (${h.brand})` : h.name}
                detail={`${n0(h.per100.kcal)} kcal · ${n0(h.per100.protein_g)} g protein per 100 ${h.basis}${h.ref.kind === 'food' ? ' · My food' : ''}`}
                onPress={() => void lastServing(h.ref).then((last) => setPortion({ kind: 'food', hit: h, initial: last ?? undefined }))}
                onAdd={() => void quickLog(h.ref, h.name, h.per100, h.servings, h.basis).catch(saveFailed)}
                added={isAdded(h.ref)}
              />
            ))}
            <SectionTitle title="Online (Open Food Facts)" />
            {online === 'loading' && <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} />}
            {online === 'offline' && <Text className="px-4 py-2 text-sm text-ink-subtle">Online results need internet.</Text>}
            {online === null && <Text className="px-4 py-2 text-sm text-ink-subtle">Press search to look online.</Text>}
            {Array.isArray(online) && online.length === 0 && <Text className="px-4 py-2 text-sm text-ink-subtle">No online results.</Text>}
            {Array.isArray(online) &&
              online.map((p, i) => (
                <FoodSearchRow
                  key={`${p.barcode}-${i}`}
                  title={p.brand ? `${p.name} (${p.brand})` : p.name}
                  detail={p.complete ? `${n0(p.per100.kcal)} kcal · ${n0(p.per100.protein_g)} g protein per 100 ${p.basis}` : 'Incomplete — check the details'}
                  onPress={() => void openOnline(p).catch(saveFailed)}
                />
              ))}
          </>
        )}
      </ScrollView>

      {addedNow.length > 0 && (
        <View
          className="absolute left-3 right-3 flex-row items-center gap-3 rounded-[20px] border border-surface-border bg-surface-sheet py-2.5 pl-4 pr-2.5"
          style={{ bottom: insets.bottom + 16, shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 10 }}
        >
          <View className="flex-1">
            <Text className="text-[15px] font-semibold text-ink">
              {addedNow.length} added to {MEAL_LABELS[meal].toLowerCase()}
            </Text>
            <Text className="text-xs tabular-nums text-ink-muted">
              {n0(addedKcal)} kcal · <Text className="text-macro-protein">{n0(addedProtein)} g protein</Text>
            </Text>
          </View>
          <Pressable onPress={() => router.back()} className="h-11 justify-center rounded-full bg-accent px-[22px] active:opacity-80">
            <Text className="font-bold text-surface">Done</Text>
          </Pressable>
        </View>
      )}

      <PortionSheet
        visible={portion !== null}
        food={portionFood}
        initial={
          portion?.kind === 'food' && portion.initial
            ? { ...portion.initial, meal }
            : portion?.kind === 'leftover'
              ? { serving: { label: 'g', grams: 1 }, servings: Math.floor(portion.leftover.remainingG * 10) / 10, meal }
              : undefined
        }
        defaultMeal={meal}
        mode="add"
        gramsOnly={portion?.kind === 'leftover'}
        maxGrams={portion?.kind === 'leftover' ? portion.leftover.remainingG : undefined}
        onSubmit={({ serving, servings, meal: m }) => {
          const save = async () => {
            if (portion?.kind === 'food') {
              const id = await logFood({ ref: portion.hit.ref, name: portion.hit.name, per100: portion.hit.per100, serving, servings, meal: m, localDate: date });
              added(portion.hit.name, [id]);
            } else if (portion?.kind === 'leftover') {
              const id = await logFromBatch({ batchId: portion.leftover.batchId, grams: serving.grams * servings, meal: m, localDate: date });
              added(portion.leftover.recipeName, [id], deleteBatchEntry);
            }
          };
          void save().catch(saveFailed);
        }}
        onClose={() => setPortion(null)}
      />

      <QuickAddSheet
        visible={quick}
        defaultMeal={meal}
        onSubmit={(v) => void quickAdd({ ...v, localDate: date }).then((id) => added(v.name ?? 'Quick add', [id])).catch(saveFailed)}
        onClose={() => setQuick(false)}
      />

      <RecipeLogSheet visible={recipe !== null} recipeId={recipe?.id ?? null} recipeName={recipe?.name ?? ''} meal={meal} error={recipeError} onSubmit={logRecipe} onClose={() => setRecipe(null)} />

      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
    </SafeAreaView>
  );

  /** Logs the food as it is now (name and values), in the amount used last time. */
  async function logRecent(r: RecentFood): Promise<void> {
    const hit = await recentFoodHit(r);
    const id = await logFood({ ref: r.ref, name: hit.name, per100: hit.per100, serving: r.serving, servings: r.servings, meal, localDate: date });
    added(hit.name, [id]);
  }

  async function openRecent(r: RecentFood) {
    setPortion({ kind: 'food', hit: await recentFoodHit(r), initial: { serving: r.serving, servings: r.servings } });
  }
}

function RecentRow({ food, added, onAdd, onPress }: { food: RecentFood; added: boolean; onAdd: () => void; onPress: () => void }) {
  const amount = food.servings === 1 ? food.serving.label : `${Number(food.servings.toFixed(2))} × ${food.serving.label}`;
  return (
    <FoodSearchRow
      title={food.name}
      detail={`${amount} · ${n0(food.kcal)} kcal · ${n0(food.protein_g)} g protein`}
      onPress={onPress}
      onAdd={onAdd}
      added={added}
    />
  );
}

function Action({ icon, label, onPress }: { icon: ReactNode; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="h-[52px] flex-1 flex-row items-center justify-center gap-1.5 rounded-[14px] bg-surface-raised active:opacity-70">
      {icon}
      <Text className="text-[13px] font-semibold text-ink">{label}</Text>
    </Pressable>
  );
}

