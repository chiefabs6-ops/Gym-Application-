import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Pencil } from 'lucide-react-native';
import { formatClock, localTime, parseClock, toLocalDateKey } from '@gym/shared';
import { colors } from '../theme';
import { BottomSheet } from './BottomSheet';
import { DayTimeRow } from './DayTimeRow';
import { DatePickerSheet } from './food/DatePickerSheet';

export interface WorkoutDetails {
  title: string | null;
  start_time: number;
  end_time: number;
  notes: string | null;
  rpe: number | null;
}

interface Props {
  /** null hides the sheet. */
  workout: WorkoutDetails | null;
  onClose: () => void;
  onSave: (fields: WorkoutDetails) => void;
}

const RPE_OPTIONS = [6, 7, 8, 9, 10] as const;
const MAX_MINUTES = 24 * 60;
/** What the length box shows. */
const wholeMinutes = (w: { start_time: number; end_time: number }) => Math.max(1, Math.round((w.end_time - w.start_time) / 60_000));

/** History → edit a past workout's name, date, start time, duration, session RPE and notes. */
export function WorkoutDetailsSheet({ workout, onClose, onSave }: Props) {
  const [title, setTitle] = useState('');
  const [dateKey, setDateKey] = useState('');
  const [time, setTime] = useState('');
  const [picking, setPicking] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  // Each opening starts from the saved values. Only the open/closed state is a dependency, so a re-render
  // (or a live-query refresh of the workout) while the sheet is open never wipes what the user typed.
  const open = workout !== null;
  const latest = useRef(workout);
  latest.current = workout;
  useEffect(() => {
    const w = latest.current;
    if (!open || !w) return;
    setTitle(w.title ?? '');
    setDateKey(toLocalDateKey(new Date(w.start_time)));
    setTime(formatClock(w.start_time));
    setPicking(false);
    setMinutes(String(wholeMinutes(w)));
    setRpe(w.rpe);
    setNotes(w.notes ?? '');
  }, [open]);

  const parsedMinutes = Number(minutes);
  const minutesValid = Number.isInteger(parsedMinutes) && parsedMinutes >= 1 && parsedMinutes <= MAX_MINUTES;

  const at = parseClock(time);
  // Day and time untouched: keep the exact start (the boxes don't show its seconds).
  const moved =
    workout !== null && (dateKey !== toLocalDateKey(new Date(workout.start_time)) || at === null || time.trim() !== formatClock(workout.start_time));
  const start = !workout ? 0 : !moved ? workout.start_time : at === null ? null : localTime(dateKey, at);
  // Length untouched: keep it exact too (the box shows whole minutes).
  const sameLength = workout !== null && parsedMinutes === wholeMinutes(workout);
  const length = workout && sameLength ? workout.end_time - workout.start_time : parsedMinutes * 60_000;
  const future = (moved || !sameLength) && start !== null && minutesValid && start + length > Date.now();
  const valid = minutesValid && start !== null && !future;

  const save = () => {
    if (!workout || !valid || start === null) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSave({
      title: title.trim() || null,
      start_time: start,
      end_time: start + length,
      notes: notes.trim() || null,
      rpe,
    });
  };

  return (
    <>
    <BottomSheet visible={workout !== null} onClose={onClose} avoidKeyboard className="px-5 pb-8 pt-3">
      <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
      <View className="mb-4 flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-accent-soft">
          <Pencil size={18} color={colors.accent} />
        </View>
        <Text className="flex-1 text-xl font-bold text-ink">Workout details</Text>
      </View>

      <Label text="Name" />
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Workout"
        maxLength={120}
        placeholderTextColor={colors.faint}
        className="mb-4 rounded-xl bg-surface-elevated px-3 py-3 text-base text-ink"
      />

      <Label text="Day and start time" />
      <DayTimeRow
        dateKey={dateKey || toLocalDateKey(new Date())}
        time={time}
        invalidTime={at === null}
        onPressDay={() => setPicking(true)}
        onChangeTime={setTime}
      />
      <Text className={`mb-4 mt-1 text-xs ${future ? 'text-settype-failure' : 'text-ink-faint'}`}>
        {future ? 'That workout would end in the future.' : 'Records and your plan follow the date.'}
      </Text>

      <Label text="Duration" hint="(minutes)" />
      <TextInput
        value={minutes}
        onChangeText={(t) => setMinutes(t.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        selectTextOnFocus
        className={`mb-1 rounded-xl bg-surface-elevated px-3 py-3 text-base text-ink ${minutesValid ? '' : 'border border-settype-failure'}`}
      />
      <Text className={`mb-4 text-xs ${minutesValid ? 'text-ink-faint' : 'text-settype-failure'}`}>
        {minutesValid ? 'Forgot to tap Finish? Fix the length here.' : `Enter 1 to ${MAX_MINUTES} minutes.`}
      </Text>

      <Label text="How hard was it?" hint="(RPE, optional)" />
      <View className="mb-4 flex-row gap-2">
        {RPE_OPTIONS.map((value) => {
          const active = rpe === value;
          return (
            <Pressable
              key={value}
              onPress={() => {
                void Haptics.selectionAsync();
                setRpe(active ? null : value);
              }}
              className={`h-11 flex-1 items-center justify-center rounded-xl border ${
                active ? 'border-accent bg-accent-soft' : 'border-surface-border bg-surface-elevated'
              }`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Effort ${value} of 10`}
            >
              <Text className={`font-bold ${active ? 'text-accent' : 'text-ink-muted'}`}>{value}</Text>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        value={notes}
        onChangeText={setNotes}
        maxLength={5000}
        placeholder="Workout notes (optional)"
        placeholderTextColor={colors.faint}
        multiline
        className="mb-5 max-h-28 rounded-xl bg-surface-elevated px-3 py-3 text-sm text-ink"
      />

      <Pressable
        onPress={save}
        disabled={!valid}
        className={`mb-2 h-14 items-center justify-center rounded-xl bg-accent ${valid ? 'active:opacity-80' : 'opacity-40'}`}
      >
        <Text className="text-base font-bold text-surface">Save</Text>
      </Pressable>
      <Pressable onPress={onClose} className="h-12 items-center justify-center rounded-xl bg-surface-elevated active:opacity-70">
        <Text className="font-semibold text-ink">Cancel</Text>
      </Pressable>
    </BottomSheet>
    <DatePickerSheet
      visible={workout !== null && picking}
      value={dateKey || toLocalDateKey(new Date())}
      maxKey={toLocalDateKey(new Date())}
      onPick={setDateKey}
      onClose={() => setPicking(false)}
    />
    </>
  );
}

function Label({ text, hint }: { text: string; hint?: string }) {
  return (
    <Text className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink-subtle">
      {text} {hint && <Text className="normal-case tracking-normal text-ink-faint">{hint}</Text>}
    </Text>
  );
}
