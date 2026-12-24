import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { addDaysToKey, localTime, parseClock, toLocalDateKey } from '@gym/shared';
import { useLiveQuery } from '../db/useLiveQuery';
import { colors } from '../theme';
import { BottomSheet } from './BottomSheet';
import { DayTimeRow } from './DayTimeRow';
import { DatePickerSheet } from './food/DatePickerSheet';

const MAX_MINUTES = 24 * 60;

export interface PastWorkout {
  templateId: string | null;
  title: string | null;
  start_time: number;
  end_time: number;
}

/** History → "+": when a workout took place and what it was; the sets are filled in on the next page. */
export function PastWorkoutSheet({ visible, onClose, onCreate }: { visible: boolean; onClose: () => void; onCreate: (w: PastWorkout) => void }) {
  const [dateKey, setDateKey] = useState('');
  const [time, setTime] = useState('18:00');
  const [minutes, setMinutes] = useState('60');
  const [routine, setRoutine] = useState<{ id: string; title: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const { data: routines } = useLiveQuery<{ id: string; title: string }>(
    'SELECT id, title FROM workout_templates WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE',
    [],
    ['workout_templates'],
  );
  const today = toLocalDateKey(new Date());

  useEffect(() => {
    if (!visible) return;
    setDateKey(addDaysToKey(toLocalDateKey(new Date()), -1));
    setTime('18:00');
    setMinutes('60');
    setRoutine(null);
    setPicking(false);
  }, [visible]);

  const at = parseClock(time);
  const length = Number(minutes);
  const lengthOk = Number.isInteger(length) && length >= 1 && length <= MAX_MINUTES;
  const start = at === null || dateKey === '' ? null : localTime(dateKey, at);
  const future = start !== null && lengthOk && start + length * 60_000 > Date.now();
  const ok = start !== null && lengthOk && !future;

  return (
    <>
      <BottomSheet visible={visible} onClose={onClose} avoidKeyboard className="px-5 pb-8 pt-3">
        <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
        <Text className="text-xl font-bold text-ink">Log a past workout</Text>
        <Text className="mb-4 mt-1 text-sm text-ink-subtle">Pick when it was. You fill in the sets on the next page.</Text>

        <View className="gap-4">
          <View className="gap-1.5">
            <Text className="text-xs text-ink-muted">Day and start time</Text>
            <DayTimeRow dateKey={dateKey || today} time={time} invalidTime={at === null} onPressDay={() => setPicking(true)} onChangeTime={setTime} />
          </View>
          <View className="gap-1.5">
            <Text className="text-xs text-ink-muted">How long (minutes)</Text>
            <TextInput
              value={minutes}
              onChangeText={(t) => setMinutes(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              selectTextOnFocus
              accessibilityLabel="Length in minutes"
              className={`min-h-12 rounded-xl bg-surface-elevated px-3 text-base tabular-nums text-ink ${lengthOk ? '' : 'border border-settype-failure'}`}
              placeholderTextColor={colors.faint}
            />
          </View>
          <View className="gap-1.5">
            <Text className="text-xs text-ink-muted">Routine</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
              {[null, ...routines].map((r) => {
                const active = (r?.id ?? null) === (routine?.id ?? null);
                return (
                  <Pressable
                    key={r?.id ?? 'none'}
                    onPress={() => setRoutine(r)}
                    className={`h-11 justify-center rounded-full border px-4 ${active ? 'border-accent bg-accent-soft' : 'border-surface-border bg-surface-elevated'}`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text className={`text-sm ${active ? 'font-semibold text-accent' : 'text-ink-muted'}`}>{r?.title ?? 'No routine'}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
          {future && <Text className="text-xs text-settype-failure">That workout would end in the future.</Text>}
          <Pressable
            disabled={!ok}
            onPress={() => {
              if (start === null) return;
              onCreate({ templateId: routine?.id ?? null, title: routine?.title ?? null, start_time: start, end_time: start + length * 60_000 });
            }}
            className={`h-14 items-center justify-center rounded-xl bg-accent ${ok ? 'active:opacity-80' : 'opacity-40'}`}
          >
            <Text className="text-base font-bold text-surface">Next: add the sets</Text>
          </Pressable>
        </View>
      </BottomSheet>
      <DatePickerSheet visible={visible && picking} value={dateKey || today} maxKey={today} onPick={setDateKey} onClose={() => setPicking(false)} />
    </>
  );
}
