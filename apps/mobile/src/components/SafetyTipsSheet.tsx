import { Pressable, ScrollView, Text, View } from 'react-native';
import { SAFETY_TIPS } from '@gym/shared';
import { BottomSheet } from './BottomSheet';

/** The plan generator's safety tips: before the first generated workout, and under Safety in the training plan. */
export function SafetyTipsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} className="max-h-[88%] pt-3">
      <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
      <Text className="px-5 text-xl font-bold text-ink">Train safely</Text>
      <ScrollView className="shrink" contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 12 }}>
        {SAFETY_TIPS.map((t) => (
          <View key={t.text} className={`flex-row gap-3 ${t.urgent ? 'rounded-xl bg-settype-failure/15 p-3' : ''}`}>
            {!t.urgent && <View className="mt-2 h-1.5 w-1.5 rounded-full bg-accent" />}
            <Text className={`flex-1 text-[15px] leading-6 text-ink ${t.urgent ? 'font-bold' : ''}`}>{t.text}</Text>
          </View>
        ))}
      </ScrollView>
      <View className="px-5 pb-8 pt-2">
        <Pressable onPress={onClose} className="h-14 items-center justify-center rounded-xl bg-accent active:opacity-80">
          <Text className="text-base font-bold text-surface">Got it</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}
