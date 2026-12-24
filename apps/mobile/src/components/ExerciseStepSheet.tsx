import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { STEP_KG_MAX, STEP_KG_MIN, parseDecimal } from '@gym/shared';
import { useSettingsStore, useUnits } from '../state/settingsStore';
import { saveFailed } from '../state/toastStore';
import { colors } from '../theme';
import { BottomSheet } from './BottomSheet';

const COMMON = { metric: [1, 1.25, 2, 2.5, 5, 10], imperial: [2.5, 5, 10, 20] } as const;

/** "Step for this exercise": how much heavier the next weight is, for "Try a heavier weight". */
export function ExerciseStepSheet({
  exercise,
  stepKg,
  onClose,
}: {
  /** null = closed. */
  exercise: { id: string; name: string } | null;
  stepKg: number;
  onClose: () => void;
}) {
  const units = useUnits();
  const [text, setText] = useState('');
  useEffect(() => {
    if (exercise) setText(units.display(stepKg, 2));
  }, [exercise?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const typed = parseDecimal(text);
  const kg = typed === null ? null : units.toKg(typed);
  const invalid = kg === null || kg < STEP_KG_MIN || kg > STEP_KG_MAX;
  const save = () => {
    if (!exercise || kg === null || invalid) return;
    const { exercise_step_kg, update } = useSettingsStore.getState();
    void update({ exercise_step_kg: { ...exercise_step_kg, [exercise.id]: kg } }).catch(saveFailed);
    onClose();
  };

  return (
    <BottomSheet visible={exercise !== null} onClose={onClose} avoidKeyboard className="px-5 pb-8 pt-3">
      <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
      <Text className="text-xl font-bold text-ink">Step for this exercise</Text>
      <Text className="mt-1 text-sm text-ink-muted">
        How much heavier the next weight is for {exercise?.name ?? ''}. Pick what your gym has.
      </Text>
      <View className="mt-4 flex-row flex-wrap gap-2">
        {COMMON[units.unit].map((v) => {
          const on = typed === v;
          return (
            <Pressable
              key={v}
              onPress={() => setText(String(v))}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              className={`min-h-11 justify-center rounded-full border px-4 ${on ? 'border-accent bg-accent-soft' : 'border-surface-border bg-surface-raised'}`}
            >
              <Text className={`text-sm ${on ? 'font-semibold text-accent' : 'text-ink-muted'}`}>
                {v} {units.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        selectTextOnFocus
        placeholder={units.label}
        placeholderTextColor={colors.subtle}
        accessibilityLabel={`Step in ${units.label}`}
        className={`mt-3 rounded-xl bg-surface-elevated px-3 py-3 text-base tabular-nums text-ink ${invalid && text !== '' ? 'border border-settype-failure' : ''}`}
      />
      <Pressable
        onPress={save}
        disabled={invalid}
        className={`mt-4 h-14 items-center justify-center rounded-xl bg-accent ${invalid ? 'opacity-40' : 'active:opacity-80'}`}
      >
        <Text className="text-base font-bold text-surface">Save</Text>
      </Pressable>
    </BottomSheet>
  );
}
