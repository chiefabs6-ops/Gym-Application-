import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronLeft, Plus, Trash2 } from 'lucide-react-native';
import { parseDecimal } from '@gym/shared';
import { getRecord } from '../db/mutate';
import { useLiveQuery } from '../db/useLiveQuery';
import { archiveFood, deleteSavedMeal, updateSavedMeal } from '../db/repositories/food';
import { archiveRecipe } from '../db/repositories/recipes';
import { saveFailed } from '../state/toastStore';
import { colors } from '../theme';
import { BottomSheet } from '../components/BottomSheet';
import { ConfirmSheet, type ConfirmRequest } from '../components/ConfirmSheet';
import { SegmentedControl } from '../components/SegmentedControl';
import { GlowBackground } from '../components/GlowBackground';

type Tab = 'foods' | 'meals' | 'recipes';
/** The most one saved food can weigh (same limit as the portion sheet and the stored schema). */
const MAX_ITEM_GRAMS = 50_000;
const n0 = (v: number | null) => (v === null ? '–' : String(Math.round(v)));

/** My foods (spec §5.5b): view, edit and delete your own foods, saved meals and recipes. */
export default function MyFoodsScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'recipes' || params.tab === 'meals' ? params.tab : 'foods');
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [editingMeal, setEditingMeal] = useState<string | null>(null);

  const { data: foods } = useLiveQuery<{ id: string; name: string; brand: string | null; kcal: number; protein_g: number | null; basis: string }>(
    `SELECT id, name, brand, kcal, protein_g, basis FROM foods WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY name COLLATE NOCASE`,
    [],
    ['foods'],
  );
  const { data: meals } = useLiveQuery<{ id: string; name: string; items: string }>(
    `SELECT id, name, items FROM saved_meals WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
    [],
    ['saved_meals'],
  );
  const { data: recipes } = useLiveQuery<{ id: string; name: string; ingredients: string }>(
    `SELECT id, name, ingredients FROM recipes WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY name COLLATE NOCASE`,
    [],
    ['recipes'],
  );

  const ask = (title: string, onConfirm: () => void) =>
    setConfirm({ title, message: 'Days you already logged keep their entries.', confirmLabel: 'Delete', tone: 'destructive', onConfirm });

  return (
    <SafeAreaView className="flex-1" edges={['top']}>
      <GlowBackground />
      <View className="flex-row items-center gap-3 px-4 pt-3">
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
          <ChevronLeft size={24} color={colors.ink} />
        </Pressable>
        <Text className="text-xl font-bold text-ink">My foods</Text>
      </View>
      <SegmentedControl
        value={tab}
        options={[
          { value: 'foods', label: 'Foods' },
          { value: 'meals', label: 'Meals' },
          { value: 'recipes', label: 'Recipes' },
        ]}
        onChange={setTab}
        className="mx-4 my-3"
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        {tab === 'foods' &&
          (foods.length === 0 ? (
            <Empty text="Foods you create, scan or save from search show up here." />
          ) : (
            foods.map((f) => (
              <Row
                key={f.id}
                title={f.brand ? `${f.name} (${f.brand})` : f.name}
                detail={`${n0(f.kcal)} kcal · ${n0(f.protein_g)} g protein per 100 ${f.basis}`}
                onPress={() => router.push({ pathname: '/food/edit', params: { mode: 'edit', foodId: f.id } })}
                onDelete={() => ask(`Delete ${f.name}?`, () => void archiveFood(f.id).catch(saveFailed))}
              />
            ))
          ))}
        {tab === 'meals' &&
          (meals.length === 0 ? (
            <Empty text="Save a logged meal from its ⋯ menu in the diary." />
          ) : (
            meals.map((m) => (
              <Row
                key={m.id}
                title={m.name}
                detail={`${(JSON.parse(m.items) as unknown[]).length} foods`}
                onPress={() => setEditingMeal(m.id)}
                onDelete={() => ask(`Delete ${m.name}?`, () => void deleteSavedMeal(m.id).catch(saveFailed))}
              />
            ))
          ))}
        {tab === 'recipes' && (
          <>
            <Pressable onPress={() => router.push('/food/recipe/new')} className="mx-4 mb-2 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-accent active:opacity-80">
              <Plus size={18} color={colors.bg} />
              <Text className="font-bold text-surface">New recipe</Text>
            </Pressable>
            {recipes.length === 0 && <Empty text="Recipes you create show up here." />}
            {recipes.map((r) => (
              <Row
                key={r.id}
                title={r.name}
                detail={`${(JSON.parse(r.ingredients) as unknown[]).length} ingredients`}
                onPress={() => router.push(`/food/recipe/${r.id}`)}
                onDelete={() => ask(`Delete ${r.name}?`, () => void archiveRecipe(r.id).catch(saveFailed))}
              />
            ))}
          </>
        )}
      </ScrollView>
      <MealEditSheet mealId={editingMeal} onClose={() => setEditingMeal(null)} />
      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
    </SafeAreaView>
  );
}

function Row({ title, detail, onPress, onDelete }: { title: string; detail: string; onPress: () => void; onDelete: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-3 border-t border-surface-border px-4 py-3 active:bg-surface-elevated">
      <View className="flex-1">
        <Text className="text-ink" numberOfLines={2}>
          {title}
        </Text>
        <Text className="text-xs text-ink-subtle">{detail}</Text>
      </View>
      <Pressable onPress={onDelete} hitSlop={10} accessibilityLabel={`Delete ${title}`}>
        <Trash2 size={18} color={colors.subtle} />
      </Pressable>
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return <Text className="px-4 pt-6 text-center text-ink-subtle">{text}</Text>;
}

/** Rename a saved meal, change the amount of a food (tap its text) and untick foods to remove. */
function MealEditSheet({ mealId, onClose }: { mealId: string | null; onClose: () => void }) {
  const [name, setName] = useState('');
  const [items, setItems] = useState<{ name: string; serving_label: string; servings: number; gramsEach: number; shown: string }[]>([]);
  const [amounts, setAmounts] = useState<string[]>([]);
  const [openAt, setOpenAt] = useState<number | null>(null);
  const [keep, setKeep] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!mealId) return;
    void getRecord('saved_meals', mealId).then((m) => {
      if (!m || m.deleted_at !== null) return;
      setName(m.name);
      const shown = m.items.map((i) => String(Number(i.servings.toFixed(2))));
      setItems(
        m.items.map((i, at) => ({
          name: i.name,
          serving_label: i.serving_label,
          servings: i.servings,
          gramsEach: i.grams / i.servings,
          shown: shown[at]!,
        })),
      );
      setAmounts(shown);
      setOpenAt(null);
      setKeep(new Set(m.items.map((_, i) => i)));
    });
  }, [mealId]);
  /** The typed amount, or the exact saved one while the box is untouched (it shows two decimals). Null = can't be saved. */
  const servingsAt = (i: number) => {
    const item = items[i];
    if (!item || amounts[i] === item.shown) return item?.servings ?? null;
    const v = parseDecimal(amounts[i] ?? '');
    return v !== null && v > 0 && v * item.gramsEach <= MAX_ITEM_GRAMS ? v : null;
  };
  const invalid = name.trim() === '' || keep.size === 0 || [...keep].some((i) => servingsAt(i) === null);
  return (
    <BottomSheet visible={mealId !== null} onClose={onClose} avoidKeyboard className="px-5 pb-8 pt-3">
      <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
      <View className="gap-4">
        <Text className="text-xl font-bold text-ink">Edit meal</Text>
        <TextInput value={name} onChangeText={setName} maxLength={120} className="rounded-xl bg-surface-elevated px-3 py-3 text-base text-ink" accessibilityLabel="Meal name" />
        {/* Scrolls, so a long meal still fits above the keyboard. */}
        <ScrollView className="max-h-72 rounded-xl bg-surface-elevated" keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {items.map((item, i) => {
            const on = keep.has(i);
            const s = servingsAt(i);
            const unit = item.serving_label === 'g' || item.serving_label === 'ml' || item.serving_label === 'oz';
            const amount = s === null ? '' : String(Number(s.toFixed(2)));
            const label = `${item.name} · ${unit ? `${amount} ${item.serving_label}` : s === null || s === 1 ? item.serving_label : `${amount} × ${item.serving_label}`}`;
            return (
              <View key={i} className={i > 0 ? 'border-t border-surface-border' : ''}>
                <View className="min-h-[48px] flex-row items-center">
                  <Pressable
                    onPress={() =>
                      setKeep((set) => {
                        const next = new Set(set);
                        if (next.has(i)) next.delete(i);
                        else next.add(i);
                        return next;
                      })
                    }
                    hitSlop={6}
                    className="h-12 w-12 items-center justify-center"
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`Keep ${item.name}`}
                  >
                    <View className={`h-5 w-5 items-center justify-center rounded ${on ? 'bg-accent' : 'border border-ink-faint'}`}>{on && <Check size={14} color={colors.bg} />}</View>
                  </Pressable>
                  <Pressable onPress={() => setOpenAt(openAt === i ? null : i)} className="min-h-[48px] flex-1 justify-center pr-3" accessibilityLabel={`Change amount of ${item.name}`}>
                    <Text className={on ? 'text-ink' : 'text-ink-subtle'} numberOfLines={1}>
                      {label}
                    </Text>
                  </Pressable>
                </View>
                {openAt === i && (
                  <View className="gap-1 px-3 pb-3">
                    <Text className="text-xs text-ink-muted">{unit ? `Amount (${item.serving_label})` : `Number of servings (${item.serving_label})`}</Text>
                    <TextInput
                      value={amounts[i]}
                      onChangeText={(t) => setAmounts((a) => a.map((v, j) => (j === i ? t : v)))}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      autoFocus
                      onSubmitEditing={() => setOpenAt(null)}
                      className={`rounded-xl bg-surface px-3 py-3 text-base tabular-nums text-ink ${s === null ? 'border border-settype-failure' : ''}`}
                      accessibilityLabel={`Amount of ${item.name}`}
                    />
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>
        <Pressable
          disabled={invalid}
          onPress={() => {
            if (mealId) {
              const kept = [...keep].sort((a, b) => a - b).map((index) => ({ index, servings: servingsAt(index)! }));
              void updateSavedMeal(mealId, { name, items: kept }).catch(saveFailed);
            }
            onClose();
          }}
          className={`h-14 items-center justify-center rounded-xl bg-accent ${invalid ? 'opacity-40' : 'active:opacity-80'}`}
        >
          <Text className="text-base font-bold text-surface">Save</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}
