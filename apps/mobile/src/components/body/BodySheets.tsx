import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import {
  ACTIVITY_LABELS,
  ACTIVITY_LEVELS,
  GAIN_RATES_KG,
  LOSE_RATES_KG,
  MIN_KCAL,
  TARGET_MAX,
  cmToFeetInches,
  feetInchesToCm,
  kgToLb,
  parseDecimal,
  toLocalDateKey,
  type ActivityLevel,
  type BodyProfile,
  type Goal,
  type GoalKind,
  type OverrideCheck,
  type Sex,
  type Targets,
  type UnitSystem,
} from '@gym/shared';
import { colors } from '../../theme';
import { saveFailed } from '../../state/toastStore';
import { BottomSheet } from '../BottomSheet';
import { SegmentedControl } from '../SegmentedControl';
import { DatePickerSheet } from '../food/DatePickerSheet';
import { Dropdown } from '../food/Dropdown';
import { formatDayKey } from '../food/dayLabel';

function Field({ label, value, onChange, numeric = true, placeholder, row }: { row?: boolean; label: string; value: string; onChange: (t: string) => void; numeric?: boolean; placeholder?: string }) {
  return (
    <View className={row ? 'flex-1 gap-1' : 'gap-1'}>
      <Text className="text-xs text-ink-muted">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        maxLength={10}
        className="rounded-xl bg-surface-elevated px-3 py-3 text-base tabular-nums text-ink"
        accessibilityLabel={label}
      />
    </View>
  );
}

function SaveButton({ disabled, label = 'Save', onPress }: { disabled: boolean; label?: string; onPress: () => void }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} className={`h-14 items-center justify-center rounded-xl bg-accent ${disabled ? 'opacity-40' : 'active:opacity-80'}`}>
      <Text className="text-base font-bold text-surface">{label}</Text>
    </Pressable>
  );
}

/** + Log weight (today or an earlier day), or fix / move / delete an existing weigh-in when `initial` is given. */
export function LogWeightSheet({
  visible,
  unit,
  toKg,
  initial,
  initialDate,
  onSave,
  onDelete,
  onClose,
}: {
  visible: boolean;
  unit: UnitSystem;
  toKg: (v: number) => number;
  /** Editing: the weigh-in's value already in the user's unit. */
  initial?: string;
  /** Editing: the weigh-in's day. */
  initialDate?: string;
  onSave: (kg: number, localDate: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState('');
  const [date, setDate] = useState(() => toLocalDateKey(new Date()));
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setValue(initial ?? '');
    setDate(initialDate ?? toLocalDateKey(new Date()));
    setPicking(false);
  }, [visible, initial, initialDate]);
  const v = parseDecimal(value);
  const kg = v === null ? null : toKg(v);
  const invalid = kg === null || kg < 20 || kg > 400;
  return (
    <>
      <BottomSheet visible={visible} onClose={onClose} avoidKeyboard className="px-5 pb-8 pt-3">
        <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
        <View className="gap-4">
          <Text className="text-xl font-bold text-ink">{initial ? 'Edit weigh-in' : 'Log weight'}</Text>
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityLabel={`Day: ${formatDayKey(date)}. Tap to change`}
            className="min-h-[48px] flex-row items-center justify-between rounded-xl bg-surface-elevated px-3 active:opacity-80"
          >
            <Text className="text-base text-ink">{formatDayKey(date)}</Text>
            <ChevronDown size={18} color={colors.muted} />
          </Pressable>
          <Field label={`Weight (${unit === 'imperial' ? 'lb' : 'kg'})`} value={value} onChange={setValue} />
          <SaveButton
            disabled={invalid}
            onPress={() => {
              if (kg === null) return;
              onSave(kg, date);
              onClose();
            }}
          />
          {onDelete && (
            <Pressable onPress={onDelete} className="h-12 items-center justify-center rounded-xl bg-surface-elevated active:opacity-80">
              <Text className="font-semibold text-settype-failure">Delete weigh-in</Text>
            </Pressable>
          )}
        </View>
      </BottomSheet>
      <DatePickerSheet
        visible={visible && picking}
        value={date}
        maxKey={toLocalDateKey(new Date())}
        onPick={setDate}
        onClose={() => setPicking(false)}
      />
    </>
  );
}

const rateLabel = (kg: number, unit: UnitSystem) => (unit === 'imperial' ? `${Number(kgToLb(kg).toFixed(2))} lb` : `${kg} kg`);
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Body details and goal (spec §8.1): height, date of birth, sex, activity, lose / maintain / gain + weekly rate. */
export function ProfileGoalSheet({
  visible,
  unit,
  profile,
  goal,
  onSave,
  onClose,
}: {
  visible: boolean;
  unit: UnitSystem;
  profile: BodyProfile | null;
  goal: Goal | null;
  onSave: (p: BodyProfile, g: Goal) => void;
  onClose: () => void;
}) {
  const [cm, setCm] = useState('');
  const [ft, setFt] = useState('');
  const [inch, setInch] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [sex, setSex] = useState<Sex>('male');
  const [activity, setActivity] = useState<ActivityLevel>('moderate');
  const [kind, setKind] = useState<GoalKind>('maintain');
  const [rate, setRate] = useState(0.5);

  useEffect(() => {
    if (!visible) return;
    const h = profile?.height_cm ?? null;
    setCm(h ? String(Math.round(h)) : '');
    const fi = h ? cmToFeetInches(h) : null;
    setFt(fi ? String(fi.feet) : '');
    setInch(fi ? String(fi.inches) : '');
    const [y, m, d] = profile?.birth_date.split('-') ?? ['', '', ''];
    setYear(y ?? '');
    setMonth(m ? String(Number(m)) : '');
    setDay(d ? String(Number(d)) : '');
    setSex(profile?.sex ?? 'male');
    setActivity(profile?.activity ?? 'moderate');
    setKind(goal?.kind ?? 'maintain');
    setRate(goal && goal.rate_kg_per_week > 0 ? goal.rate_kg_per_week : 0.5);
  }, [visible, profile, goal]);

  const heightCm = unit === 'imperial' ? (parseDecimal(ft) !== null ? feetInchesToCm(parseDecimal(ft)!, parseDecimal(inch) ?? 0) : null) : parseDecimal(cm);
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const dob = new Date(y, m - 1, d, 12);
  const validDob = y > 1900 && dob.getFullYear() === y && dob.getMonth() === m - 1 && dob.getDate() === d && dob < new Date();
  const rates = kind === 'lose' ? LOSE_RATES_KG : kind === 'gain' ? GAIN_RATES_KG : [];
  const effectiveRate = kind === 'maintain' ? 0 : (rates as readonly number[]).includes(rate) ? rate : 0.5;
  const invalid = heightCm === null || heightCm < 100 || heightCm > 250 || !validDob;
  const heightUnit = unit === 'imperial' ? 'ft/in' : 'cm';
  const problem =
    heightCm === null ? `Enter your height (${heightUnit}).`
    : heightCm < 100 || heightCm > 250 ? 'Height must be between 100 and 250 cm (3 ft 4 in – 8 ft 2 in).'
    : !validDob ? 'Enter a real date of birth: day, month and a 4-digit year.'
    : null;

  return (
    <BottomSheet visible={visible} onClose={onClose} avoidKeyboard className="max-h-[90%] pt-3">
      <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text className="text-xl font-bold text-ink">Body &amp; goal</Text>
        {unit === 'imperial' ? (
          <View className="flex-row gap-3">
            <Field row label="Height (ft)" value={ft} onChange={setFt} />
            <Field row label="(in)" value={inch} onChange={setInch} />
          </View>
        ) : (
          <Field label="Height (cm)" value={cm} onChange={setCm} />
        )}
        <View className="flex-row gap-3">
          <Field row label="Day of birth" value={day} onChange={setDay} placeholder="DD" />
          <Field row label="Month" value={month} onChange={setMonth} placeholder="MM" />
          <Field row label="Year" value={year} onChange={setYear} placeholder="YYYY" />
        </View>
        <SegmentedControl value={sex} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} onChange={setSex} />
        <Dropdown label="Activity level" value={activity} options={ACTIVITY_LEVELS} format={(a) => ACTIVITY_LABELS[a]} onChange={setActivity} />
        <SegmentedControl
          value={kind}
          options={[
            { value: 'lose', label: 'Lose' },
            { value: 'maintain', label: 'Maintain' },
            { value: 'gain', label: 'Gain' },
          ]}
          onChange={setKind}
        />
        {kind !== 'maintain' && (
          <View className="flex-row flex-wrap gap-2">
            {rates.map((r) => (
              <Pressable key={r} onPress={() => setRate(r)} className={`rounded-full border px-4 py-2 ${effectiveRate === r ? 'border-accent bg-accent-soft' : 'border-surface-border'}`}>
                <Text className={effectiveRate === r ? 'font-semibold text-accent' : 'text-ink-muted'}>{rateLabel(r, unit)} / week</Text>
              </Pressable>
            ))}
          </View>
        )}
        {problem && <Text className="text-xs text-settype-failure">{problem}</Text>}
        <SaveButton
          disabled={invalid}
          onPress={() => {
            if (heightCm === null) return;
            onSave({ birth_date: `${y}-${pad2(m)}-${pad2(d)}`, sex, height_cm: heightCm, activity }, { kind, rate_kg_per_week: effectiveRate });
            onClose();
          }}
        />
      </ScrollView>
    </BottomSheet>
  );
}

const TARGET_LABELS: Record<keyof Targets, string> = { kcal: 'Calories (kcal)', protein_g: 'Protein (g)', carbs_g: 'Carbs (g)', fat_g: 'Fat (g)' };

/** Hand-edit one target (spec §8.2). Refused: calories below the minimum, and macros that can't add up to the calories. */
export function TargetEditSheet({
  target,
  current,
  sex,
  onSave,
  onClose,
}: {
  target: keyof Targets | null;
  current: Targets | null;
  sex: Sex;
  onSave: (key: keyof Targets, value: number) => Promise<OverrideCheck>;
  onClose: () => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (target && current) setValue(String(Math.round(current[target])));
    setError(null);
  }, [target, current]);
  const v = parseDecimal(value);
  const belowMin = target === 'kcal' && v !== null && v < MIN_KCAL[sex];
  const aboveMax = target !== null && v !== null && v > TARGET_MAX[target];
  return (
    <BottomSheet visible={target !== null} onClose={onClose} avoidKeyboard className="px-5 pb-8 pt-3">
      <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
      {target && (
        <View className="gap-4">
          <Text className="text-xl font-bold text-ink">Edit {TARGET_LABELS[target].replace(/ \(.+\)/, '').toLowerCase()} target</Text>
          <Field label={TARGET_LABELS[target]} value={value} onChange={setValue} />
          {belowMin && <Text className="text-xs text-settype-failure">Minimum {MIN_KCAL[sex].toLocaleString()} kcal</Text>}
          {aboveMax && (
            <Text className="text-xs text-settype-failure">
              Maximum {TARGET_MAX[target].toLocaleString()} {target === 'kcal' ? 'kcal' : 'g'}
            </Text>
          )}
          {error && <Text className="text-xs text-settype-failure">{error}</Text>}
          <SaveButton
            disabled={v === null || belowMin || aboveMax}
            onPress={() => {
              if (v === null) return;
              void onSave(target, v).then((r) => {
                if (r.ok) return onClose();
                const sum = Math.round(r.kcal).toLocaleString();
                setError(
                  'min' in r
                    ? `Your macros add up to ${sum} kcal, below your minimum of ${r.min.toLocaleString()} kcal.`
                    : `The macros you set add up to ${sum} kcal. The most they can be is ${Math.round(r.max).toLocaleString()} kcal.`,
                );
              }).catch(saveFailed);
            }}
          />
        </View>
      )}
    </BottomSheet>
  );
}
