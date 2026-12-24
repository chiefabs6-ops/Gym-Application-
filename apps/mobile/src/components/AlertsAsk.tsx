import { useEffect, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { Bell } from 'lucide-react-native';
import { answerAlertsAsk, useAlertsAskStore } from '../state/alertsAskStore';
import { saveFailed } from '../state/toastStore';
import { colors } from '../theme';
import { BottomSheet } from './BottomSheet';
import { useDeviceLocked } from './LockScreenWorkout';

/**
 * The one-time question before Android's own alerts question. Mounted once in the root layout. It waits while the
 * phone is locked (the lock-screen workout is showing) or the app is in the background, and opens when you are back.
 */
export function AlertsAsk() {
  const open = useAlertsAskStore((s) => s.open);
  const locked = useDeviceLocked();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);

  const answer = (accept: boolean) => void answerAlertsAsk(accept).catch(saveFailed);

  return (
    // Not dismissable: it slides up while someone is tapping sets, and a stray tap must not count as "Not now" for good.
    <BottomSheet visible={open && foreground && !locked} dismissable={false} onClose={() => {}} className="px-5 pb-8 pt-3">
      <View className="mb-4 h-1 w-10 self-center rounded-full bg-surface-border" />
      <View className="mb-5 items-center gap-3">
        <View className="h-14 w-14 items-center justify-center rounded-full bg-accent-soft">
          <Bell size={24} color={colors.accent} />
        </View>
        <Text className="text-center text-base leading-6 text-ink">Get told when your rest is over, also when the phone is locked.</Text>
      </View>
      <Pressable
        onPress={() => answer(true)}
        className="mb-2 h-14 items-center justify-center rounded-xl bg-accent active:opacity-80"
        accessibilityRole="button"
      >
        <Text className="text-base font-bold text-surface">Turn on alerts</Text>
      </Pressable>
      <Pressable onPress={() => answer(false)} className="h-12 items-center justify-center rounded-xl bg-surface-elevated" accessibilityRole="button">
        <Text className="font-semibold text-ink">Not now</Text>
      </Pressable>
    </BottomSheet>
  );
}
