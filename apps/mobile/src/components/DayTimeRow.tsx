import { Pressable, Text, TextInput, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { colors } from '../theme';
import { formatDayKey } from './food/dayLabel';

/**
 * A day (opens the calendar) next to a typed start time. The calendar is a sheet of its own, so the parent renders
 * `DatePickerSheet` after this row's sheet and opens it from `onPressDay`.
 */
export function DayTimeRow({
  dateKey,
  time,
  invalidTime,
  onPressDay,
  onChangeTime,
}: {
  dateKey: string;
  time: string;
  invalidTime: boolean;
  onPressDay: () => void;
  onChangeTime: (text: string) => void;
}) {
  return (
    <View className="flex-row gap-3">
      <Pressable
        onPress={onPressDay}
        className="min-h-12 flex-1 flex-row items-center justify-between rounded-xl bg-surface-elevated px-3 active:opacity-80"
        accessibilityLabel={`Day: ${formatDayKey(dateKey)}. Tap to change`}
      >
        <Text className="text-base text-ink">{formatDayKey(dateKey)}</Text>
        <ChevronDown size={18} color={colors.muted} />
      </Pressable>
      <TextInput
        value={time}
        onChangeText={onChangeTime}
        keyboardType="number-pad"
        selectTextOnFocus
        maxLength={5}
        placeholder="18:30"
        placeholderTextColor={colors.faint}
        accessibilityLabel="Start time"
        className={`min-h-12 w-24 rounded-xl bg-surface-elevated px-3 text-center text-base tabular-nums text-ink ${invalidTime ? 'border border-settype-failure' : ''}`}
      />
    </View>
  );
}
