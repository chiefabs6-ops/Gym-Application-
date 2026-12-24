import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { TrendingUp, X } from 'lucide-react-native';
import type { LoadSuggestion } from '@gym/shared';
import { useUnits } from '../state/settingsStore';
import { colors } from '../theme';
import { ExerciseStepSheet } from './ExerciseStepSheet';

/** "Try 62.5 kg: you did 3 × 12 at 60 kg". Only a suggestion: nothing changes until Use is tapped. */
export function TryHeavierChip({
  exerciseId,
  name,
  suggestion,
  stepKg,
  onUse,
  onClose,
}: {
  exerciseId: string;
  name: string;
  suggestion: LoadSuggestion;
  stepKg: number;
  onUse: () => void;
  onClose: () => void;
}) {
  const units = useUnits();
  const [stepOpen, setStepOpen] = useState(false);
  const did = `you did ${suggestion.sets} × ${suggestion.reps} ${suggestion.from_kg > 0 ? `at ${units.format(suggestion.from_kg, 2)}` : 'without weight'}`;
  return (
    <View className="mb-3 flex-row items-center rounded-xl border border-accent/40 bg-accent-soft pl-3">
      <Pressable
        onPress={() => setStepOpen(true)}
        className="min-h-12 flex-1 flex-row items-center gap-2 py-2 active:opacity-70"
        accessibilityLabel={`Try ${units.format(suggestion.weight_kg, 2)}: ${did}. Tap to change the step for this exercise`}
      >
        <TrendingUp size={16} color={colors.accent} />
        <Text className="flex-1 text-sm leading-5 text-ink-muted">
          <Text className="font-semibold text-ink">Try {units.format(suggestion.weight_kg, 2)}:</Text> {did}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          onUse();
        }}
        className="min-h-12 items-center justify-center px-3 active:opacity-70"
        accessibilityLabel={`Use ${units.format(suggestion.weight_kg, 2)}`}
      >
        <Text className="font-bold text-accent">Use</Text>
      </Pressable>
      <Pressable onPress={onClose} className="min-h-12 w-11 items-center justify-center active:opacity-70" accessibilityLabel="Not today">
        <X size={16} color={colors.muted} />
      </Pressable>
      <ExerciseStepSheet exercise={stepOpen ? { id: exerciseId, name } : null} stepKg={stepKg} onClose={() => setStepOpen(false)} />
    </View>
  );
}
