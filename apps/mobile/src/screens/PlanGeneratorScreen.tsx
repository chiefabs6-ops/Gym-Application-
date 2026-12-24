import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeftRight, ChevronLeft, ShieldAlert, X } from 'lucide-react-native';
import {
  DEFAULT_EXERCISES,
  GENERATED_NOTICE,
  SAFETY_CHECK,
  SPLITS,
  SPLIT_LABELS,
  alternatives,
  estimatedMinutes,
  firstGeneratorStep,
  formatDuration,
  generatePlan,
  isKnownMinor,
  nextGeneratorStep,
  swapExercise,
  toLocalDateKey,
  validDays,
  type GeneratedExercise,
  type GeneratedPlan,
  type GeneratorEvent,
  type GeneratorInput,
  type GeneratorStep,
} from '@gym/shared';
import { BottomSheet } from '../components/BottomSheet';
import { ConfirmSheet, type ConfirmRequest } from '../components/ConfirmSheet';
import { GlowBackground } from '../components/GlowBackground';
import { countLinkedRoutines, saveGeneratedPlan } from '../db/repositories/plan';
import { getSettings, useSettingsStore } from '../state/settingsStore';
import { saveFailed, showToast } from '../state/toastStore';
import { colors } from '../theme';

const EXERCISES = new Map(DEFAULT_EXERCISES.map((e) => [e.id, e]));
const nameOf = (id: string) => EXERCISES.get(id)?.name ?? '';

/** The answers as shown: "Not sure" is Full body. */
type SplitAnswer = GeneratorInput['split'] | 'not_sure';
interface Answers extends Omit<GeneratorInput, 'split'> {
  split: SplitAnswer;
}
const DEFAULTS: Answers = { split: 'not_sure', days: 2, level: 'new', goal: 'general', equipment: 'gym', minutes: 45 };
const splitOf = (a: SplitAnswer): GeneratorInput['split'] => (a === 'not_sure' ? 'full_body' : a);

/**
 * Starter plan: safety check, six questions, review, save (spec docs/superpowers/specs/2026-12-24-plan-generator-design.md).
 * Which page can follow which is decided by nextGeneratorStep(), so no plan is reached without the check.
 */
export default function PlanGeneratorScreen() {
  const [step, setStep] = useState<GeneratorStep>(() => {
    const { plan_safety_ok_at, nutrition } = getSettings();
    return firstGeneratorStep({
      okAt: plan_safety_ok_at,
      now: Date.now(),
      minor: isKnownMinor(nutrition?.profile.birth_date, toLocalDateKey(new Date())),
    });
  });
  const [answers, setAnswers] = useState<Answers>(DEFAULTS);
  const [plan, setPlan] = useState<GeneratedPlan | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [saving, setSaving] = useState(false);

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const go = (event: GeneratorEvent) => {
    const next = nextGeneratorStep(step, event);
    if (next.passed) void useSettingsStore.getState().update({ plan_safety_ok_at: Date.now() }).catch(saveFailed);
    if (next.step === 'leave') leave();
    else setStep(next.step);
  };

  // Android Back goes one page back in here, not straight out.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      go('back');
      return true;
    });
    return () => sub.remove();
  });

  const input: GeneratorInput = { ...answers, split: splitOf(answers.split) };

  const store = async (p: GeneratedPlan) => {
    if (saving) return;
    setSaving(true);
    try {
      await saveGeneratedPlan(p);
      showToast({ message: 'Plan saved. Your first workout is ready.' });
      router.dismissTo('/');
    } catch (e) {
      saveFailed(e);
      setSaving(false);
    }
  };
  /** A plan that is already there is only replaced after a yes. */
  const save = async () => {
    if (!plan) return;
    const current = getSettings().training_plan;
    if (!current) return store(plan);
    const linked = await countLinkedRoutines(current.days.map((d) => d.id));
    setConfirm({
      title: 'Replace your training plan?',
      message:
        `Your plan (${current.days.map((d) => d.name).join(', ')}) will be replaced.` +
        (linked > 0 ? ` Your ${linked} linked routine${linked === 1 ? ' stays' : 's stay'}, but without a plan day.` : ''),
      confirmLabel: 'Replace plan',
      onConfirm: () => void store(plan),
    });
  };

  return (
    <SafeAreaView className="flex-1" edges={['top', 'bottom']}>
      <GlowBackground />
      <View className="flex-row items-center gap-3 border-b border-surface-border px-4 py-3">
        <Pressable
          onPress={() => go('back')}
          hitSlop={4}
          className="h-10 w-10 items-center justify-center rounded-xl bg-surface-raised active:opacity-70"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={20} color={colors.ink} />
        </Pressable>
        <Text className="flex-1 text-lg font-bold text-ink">{step === 'review' ? 'Your plan' : 'Generate a plan'}</Text>
      </View>

      {step === 'safety' && <SafetyCheck onNone={() => go('none_apply')} onSome={() => go('one_applies')} />}
      {step === 'gp' && (
        <Stop text={SAFETY_CHECK.gpFirst}>
          <Secondary label={SAFETY_CHECK.gpOk} onPress={() => go('gp_ok')} />
          <Secondary label={SAFETY_CHECK.under18} onPress={() => go('under_18')} />
          <Primary label="Back" onPress={() => go('back')} />
        </Stop>
      )}
      {step === 'adults' && (
        <Stop text={SAFETY_CHECK.adultsOnly}>
          <Primary label="Back" onPress={() => go('back')} />
        </Stop>
      )}
      {step === 'questions' && (
        <Questions
          answers={answers}
          onChange={setAnswers}
          onGenerate={() => {
            setPlan(generatePlan(input));
            go('generate');
          }}
        />
      )}
      {step === 'review' && plan && (
        <Review plan={plan} input={input} saving={saving} onChange={setPlan} onSave={() => void save().catch(saveFailed)} onBack={() => go('back')} />
      )}
      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
    </SafeAreaView>
  );
}

const page = { padding: 20, paddingBottom: 32, gap: 16 };

function Primary({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={`min-h-[52px] items-center justify-center rounded-full bg-accent px-4 ${disabled ? 'opacity-40' : 'active:opacity-80'}`}
    >
      <Text className="text-base font-bold text-surface">{label}</Text>
    </Pressable>
  );
}

function Secondary({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="min-h-[52px] items-center justify-center rounded-full bg-surface-elevated px-4 active:opacity-80">
      <Text className="text-base font-semibold text-ink">{label}</Text>
    </Pressable>
  );
}

/* ───────────────────────────── Safety check ───────────────────────────── */

function SafetyCheck({ onNone, onSome }: { onNone: () => void; onSome: () => void }) {
  return (
    <ScrollView contentContainerStyle={page}>
      <Text className="font-display text-[28px] leading-9 text-ink">{SAFETY_CHECK.title}</Text>
      <Text className="text-base leading-6 text-ink">{SAFETY_CHECK.intro}</Text>
      <View className="gap-3 rounded-[20px] border border-surface-border border-t-surface-highlight bg-surface-raised p-5">
        {SAFETY_CHECK.points.map((p) => (
          <View key={p} className="flex-row gap-3">
            <View className="mt-2.5 h-1.5 w-1.5 rounded-full bg-pr" />
            <Text className="flex-1 text-base leading-6 text-ink">{p}</Text>
          </View>
        ))}
      </View>
      {/* The same weight for both: the check must not steer the answer. */}
      <Secondary label={SAFETY_CHECK.none} onPress={onNone} />
      <Secondary label={SAFETY_CHECK.some} onPress={onSome} />
    </ScrollView>
  );
}

function Stop({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <ScrollView contentContainerStyle={{ ...page, flexGrow: 1, justifyContent: 'center' }}>
      <View className="mb-2 items-center gap-4">
        <View className="h-14 w-14 items-center justify-center rounded-full bg-pr/15">
          <ShieldAlert size={26} color={colors.pr} />
        </View>
        <Text className="text-center text-lg leading-7 text-ink">{text}</Text>
      </View>
      {children}
    </ScrollView>
  );
}

/* ───────────────────────────── Questions ───────────────────────────── */

function Questions({ answers, onChange, onGenerate }: { answers: Answers; onChange: (a: Answers) => void; onGenerate: () => void }) {
  const split = splitOf(answers.split);
  const days = validDays(split);
  const set = <K extends keyof Answers>(key: K, value: Answers[K]) => {
    const next = { ...answers, [key]: value };
    // The days go with the plan type: another type starts at its lowest.
    if (key === 'split' && !validDays(splitOf(next.split)).includes(next.days)) next.days = validDays(splitOf(next.split))[0]!;
    onChange(next);
  };
  return (
    <ScrollView contentContainerStyle={{ ...page, gap: 22 }}>
      <Question
        title="Plan type"
        value={answers.split}
        options={[...SPLITS.map((s) => ({ value: s as SplitAnswer, label: SPLIT_LABELS[s] })), { value: 'not_sure', label: 'Not sure' }]}
        onChange={(v) => set('split', v)}
        hint={answers.split === 'not_sure' ? 'You get Full body: a good start for most people.' : undefined}
      />
      <Question
        title="Days a week"
        value={answers.days}
        options={days.map((d) => ({ value: d, label: String(d) }))}
        onChange={(v) => set('days', v)}
        hint={split === 'push_pull_legs' && answers.days === 3 ? 'Each muscle is trained once a week. Full body trains everything twice.' : undefined}
      />
      <Question
        title="Experience"
        value={answers.level}
        options={[
          { value: 'new', label: 'New (under 6 months)' },
          { value: 'some', label: 'Some' },
        ]}
        onChange={(v) => set('level', v)}
      />
      <Question
        title="Goal"
        value={answers.goal}
        options={[
          { value: 'general', label: 'General fitness' },
          { value: 'muscle', label: 'Build muscle' },
          { value: 'strength', label: 'Get stronger' },
        ]}
        onChange={(v) => set('goal', v)}
      />
      <Question
        title="Equipment"
        value={answers.equipment}
        options={[
          { value: 'gym', label: 'Full gym' },
          { value: 'dumbbells', label: 'Dumbbells and a bench' },
          { value: 'none', label: 'No equipment' },
        ]}
        onChange={(v) => set('equipment', v)}
        hint={answers.equipment === 'none' ? 'Your own bodyweight and a resistance band.' : undefined}
      />
      <Question
        title="Time per workout"
        value={answers.minutes}
        options={([30, 45, 60] as const).map((m) => ({ value: m, label: `${m} min` }))}
        onChange={(v) => set('minutes', v)}
      />
      <Primary label="Show my plan" onPress={onGenerate} />
    </ScrollView>
  );
}

function Question<T extends string | number>({
  title,
  value,
  options,
  onChange,
  hint,
}: {
  title: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={title}>
      <Text className="text-base font-semibold text-ink">{title}</Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              className={`min-h-11 justify-center rounded-full border px-4 ${on ? 'border-accent bg-accent-soft' : 'border-surface-border bg-surface-raised'}`}
            >
              <Text className={`text-[15px] ${on ? 'font-semibold text-accent' : 'text-ink'}`}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {hint && <Text className="text-[13px] leading-5 text-ink-muted">{hint}</Text>}
    </View>
  );
}

/* ───────────────────────────── Review ───────────────────────────── */

function Review({
  plan,
  input,
  saving,
  onChange,
  onSave,
  onBack,
}: {
  plan: GeneratedPlan;
  input: GeneratorInput;
  saving: boolean;
  onChange: (p: GeneratedPlan) => void;
  onSave: () => void;
  onBack: () => void;
}) {
  /** The exercise being swapped: day and place in it. */
  const [swapping, setSwapping] = useState<{ day: number; at: number } | null>(null);

  const setDay = (day: number, exercises: GeneratedExercise[]) =>
    onChange({ ...plan, days: plan.days.map((d, i) => (i === day ? { ...d, exercises, minutes: estimatedMinutes(exercises) } : d)) });

  const target = swapping ? plan.days[swapping.day]!.exercises[swapping.at]! : null;
  const options = useMemo(() => {
    if (!swapping || !target) return [];
    const used = new Set(plan.days[swapping.day]!.exercises.map((e) => e.exercise_id));
    return alternatives(target.slot, input.equipment).filter((id) => !used.has(id));
  }, [swapping, target, plan, input.equipment]);

  return (
    <>
      <ScrollView contentContainerStyle={page}>
        <View className="flex-row gap-3 rounded-[20px] bg-pr/10 p-4">
          <ShieldAlert size={18} color={colors.pr} style={{ marginTop: 2 }} />
          <Text className="flex-1 text-sm leading-5 text-ink">{GENERATED_NOTICE}</Text>
        </View>
        <View className="gap-1.5">
          <Text className="font-display text-2xl text-ink">{plan.name}</Text>
          {plan.notes.map((n) => (
            <Text key={n} className="text-sm leading-5 text-ink-muted">
              {n}
            </Text>
          ))}
        </View>

        {plan.days.map((day, d) => (
          <View key={day.name} className="rounded-[20px] border border-surface-border border-t-surface-highlight bg-surface-raised py-2">
            <View className="flex-row items-baseline justify-between px-4 py-2">
              <Text className="text-lg font-semibold text-ink">{day.name}</Text>
              <Text className="text-[13px] text-ink-muted">About {day.minutes} minutes</Text>
            </View>
            {day.exercises.map((e, i) => {
              const canSwap = alternatives(e.slot, input.equipment).some((id) => !day.exercises.some((x) => x.exercise_id === id));
              return (
                <View key={e.exercise_id} className="flex-row items-center gap-1 border-t border-surface-elevated py-2.5 pl-4 pr-1.5">
                  <View className="flex-1 gap-0.5">
                    <Text className="text-base font-medium text-ink">{nameOf(e.exercise_id)}</Text>
                    <Text className="text-[13px] tabular-nums text-ink-muted">
                      {e.sets} × {e.duration_s !== null ? formatDuration(e.duration_s) : `${e.rep_min}–${e.rep_max}`} · rest {formatDuration(e.rest_seconds)}
                    </Text>
                    <Text className="text-[13px] leading-[18px] text-ink-muted">{e.why}</Text>
                  </View>
                  {canSwap && (
                    <Pressable
                      onPress={() => setSwapping({ day: d, at: i })}
                      className="h-11 w-11 items-center justify-center rounded-full active:bg-surface-elevated"
                      accessibilityLabel={`Swap ${nameOf(e.exercise_id)}`}
                    >
                      <ArrowLeftRight size={17} color={colors.muted} />
                    </Pressable>
                  )}
                  {day.exercises.length > 1 && (
                    <Pressable
                      onPress={() => setDay(d, day.exercises.filter((_, j) => j !== i))}
                      className="h-11 w-11 items-center justify-center rounded-full active:bg-surface-elevated"
                      accessibilityLabel={`Remove ${nameOf(e.exercise_id)}`}
                    >
                      <X size={17} color={colors.muted} />
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        ))}

        <Primary label="Save plan" onPress={onSave} disabled={saving} />
        <Secondary label="Change answers" onPress={onBack} />
      </ScrollView>

      <BottomSheet visible={swapping !== null} onClose={() => setSwapping(null)} className="max-h-[80%] pt-3">
        <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
        <Text className="px-5 text-xl font-bold text-ink">Swap {target ? nameOf(target.exercise_id) : ''}</Text>
        <Text className="mt-1 px-5 text-sm text-ink-muted">{target?.why ?? ''}</Text>
        <ScrollView className="shrink" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 8 }}>
          {options.map((id) => (
            <Pressable
              key={id}
              onPress={() => {
                if (!swapping) return;
                setDay(
                  swapping.day,
                  plan.days[swapping.day]!.exercises.map((e, i) => (i === swapping.at ? swapExercise(e, id, input.goal) : e)),
                );
                setSwapping(null);
              }}
              className="min-h-[52px] justify-center rounded-xl bg-surface-elevated px-4 active:opacity-80"
            >
              <Text className="text-base font-medium text-ink">{nameOf(id)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </BottomSheet>
    </>
  );
}
