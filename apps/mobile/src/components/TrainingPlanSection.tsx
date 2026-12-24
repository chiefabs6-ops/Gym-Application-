import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { CalendarDays, ChevronDown, ChevronUp, Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react-native';
import {
  addPlanDay,
  MAX_PLAN_DAYS,
  movePlanDay,
  PLAN_PRESETS,
  planFromPreset,
  removedDayIds,
  removePlanDay,
  renamePlanDay,
  type TrainingPlan,
} from '@gym/shared';
import { countLinkedRoutines, setTrainingPlan } from '../db/repositories/plan';
import { getSettings, useSettingsStore } from '../state/settingsStore';
import { saveFailed } from '../state/toastStore';
import { colors } from '../theme';
import { ConfirmSheet, type ConfirmRequest } from './ConfirmSheet';
import { SafetyTipsSheet } from './SafetyTipsSheet';
import { SettingsCard } from './SettingsControls';

/** Training split: pick a preset, then rename / add / remove / reorder its days. Days run as a rotation. */
export function TrainingPlanSection() {
  const plan = useSettingsStore((s) => s.training_plan);
  /** Only people who used the plan generator have passed its safety check. */
  const usedGenerator = useSettingsStore((s) => s.plan_safety_ok_at !== null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [tipsOpen, setTipsOpen] = useState(false);

  const save = (next: TrainingPlan | null, removed?: readonly string[]) => void setTrainingPlan(next, removed).catch(saveFailed);

  /**
   * Applies a change, confirming first when routines would lose their day, or when a plan the user edited would be
   * replaced (`replaces`): it isn't one of the chips, so it can't be picked again.
   */
  const apply = async (
    next: TrainingPlan | null,
    what: string,
    { removed = removedDayIds(plan, next), replaces = false }: { removed?: string[]; replaces?: boolean } = {},
  ) => {
    const linked = await countLinkedRoutines(removed);
    const losesEdits = replaces && plan !== null && plan.preset === null;
    if (linked === 0 && !losesEdits) return save(next, removed);
    setConfirm({
      title: what,
      message: [
        losesEdits && 'The days you set up yourself will be lost.',
        linked > 0 && `${linked} routine${linked === 1 ? '' : 's'} will no longer be linked to a plan day.`,
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: 'Continue',
      tone: 'destructive',
      onConfirm: () => save(next, removed),
    });
  };

  /** Renames in the plan as it is now: the row may be going away because its day was just deleted. */
  const rename = (id: string, name: string) => {
    const now = getSettings().training_plan;
    if (now?.days.some((d) => d.id === id)) save(renamePlanDay(now, id, name));
  };

  return (
    <SettingsCard title="Training plan" icon={<CalendarDays size={18} color={colors.accent} />}>
      <Text className="mb-2 text-xs leading-4 text-ink-subtle">
        Days run in order. The Workout tab offers the day after your last finished one.
      </Text>
      <View className="flex-row flex-wrap gap-2 py-2">
        <PresetChip
          label="None"
          active={plan === null}
          onPress={() => void apply(null, 'Remove your training plan?', { replaces: true }).catch(saveFailed)}
        />
        {PLAN_PRESETS.map((p) => (
          <PresetChip
            key={p.id}
            label={p.name}
            active={plan?.preset === p.id}
            onPress={() => void apply(planFromPreset(p.id), `Switch to ${p.name}?`, { replaces: true }).catch(saveFailed)}
          />
        ))}
      </View>

      {plan?.days.map((d, i) => (
        <View key={d.id} className="flex-row items-center gap-1 py-1.5">
          <Text className="w-6 text-sm text-ink-subtle">{i + 1}.</Text>
          <DayName name={d.name} onRename={(name) => rename(d.id, name)} />
          <IconBtn label="Move up" disabled={i === 0} onPress={() => save(movePlanDay(plan, d.id, -1))}>
            <ChevronUp size={16} color={colors.muted} />
          </IconBtn>
          <IconBtn
            label="Move down"
            disabled={i === plan.days.length - 1}
            onPress={() => save(movePlanDay(plan, d.id, 1))}
          >
            <ChevronDown size={16} color={colors.muted} />
          </IconBtn>
          <IconBtn
            label={`Delete ${d.name}`}
            onPress={() => void apply(removePlanDay(plan, d.id), `Delete “${d.name}”?`, { removed: [d.id] }).catch(saveFailed)}
          >
            <Trash2 size={16} color={colors.danger} />
          </IconBtn>
        </View>
      ))}

      {plan && plan.days.length < MAX_PLAN_DAYS && (
        <Pressable
          onPress={() => save(addPlanDay(plan, ''))}
          className="mt-1 flex-row items-center gap-1 self-start rounded-full border border-dashed border-surface-border px-3 py-1.5 active:opacity-70"
        >
          <Plus size={14} color={colors.muted} />
          <Text className="text-sm text-ink-muted">Add day</Text>
        </Pressable>
      )}
      <View className="mt-3 gap-2">
        <Pressable
          onPress={() => router.push('/plan/generate')}
          className="min-h-12 flex-row items-center gap-3 rounded-xl bg-surface-elevated px-3 py-2.5 active:opacity-80"
        >
          <Sparkles size={18} color={colors.accent} />
          <View className="flex-1">
            <Text className="text-base font-medium text-ink">Generate a plan</Text>
            <Text className="text-xs leading-4 text-ink-subtle">Answer six questions and get a starter plan you can change.</Text>
          </View>
        </Pressable>
        {usedGenerator && (
          <Pressable
            onPress={() => setTipsOpen(true)}
            className="min-h-12 flex-row items-center gap-3 rounded-xl bg-surface-elevated px-3 py-2.5 active:opacity-80"
          >
            <ShieldCheck size={18} color={colors.accent} />
            <Text className="flex-1 text-base font-medium text-ink">Safety</Text>
          </Pressable>
        )}
      </View>
      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
      <SafetyTipsSheet visible={tipsOpen} onClose={() => setTipsOpen(false)} />
    </SettingsCard>
  );
}

/** Inline rename: saved on blur / submit, or when the card closes; a blank name is ignored (keeps the old one). */
function DayName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(name);
  // Follow outside changes (e.g. switching preset) while not being edited.
  useEffect(() => setText(name), [name]);
  const latest = useRef({ text, name, onRename });
  latest.current = { text, name, onRename };
  const commit = () => {
    if (text.trim() && text.trim() !== name) onRename(text);
    else setText(name);
  };
  useEffect(
    () => () => {
      const { text: typed, name: saved, onRename: rename } = latest.current;
      if (typed.trim() && typed.trim() !== saved) rename(typed);
    },
    [],
  );
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onBlur={commit}
      onSubmitEditing={commit}
      maxLength={40}
      className="flex-1 rounded-xl bg-surface-elevated px-3 py-2 text-base text-ink"
    />
  );
}

function PresetChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      className={`rounded-full border px-3 py-1.5 ${active ? 'border-accent bg-accent-soft' : 'border-surface-border bg-surface-raised'}`}
    >
      <Text className={`text-sm ${active ? 'font-semibold text-accent' : 'text-ink-muted'}`}>{label}</Text>
    </Pressable>
  );
}

function IconBtn({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={`h-9 w-9 items-center justify-center rounded-full ${disabled ? 'opacity-30' : 'active:opacity-60'}`}
    >
      {children}
    </Pressable>
  );
}
