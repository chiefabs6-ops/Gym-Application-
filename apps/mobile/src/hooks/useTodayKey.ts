import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { toLocalDateKey } from '@gym/shared';

/** Today's date key. Tabs stay mounted for days, so it moves on by itself: when the app comes back, or at midnight. */
export function useTodayKey(): string {
  const [key, setKey] = useState(() => toLocalDateKey(new Date()));
  useEffect(() => {
    const refresh = () => setKey(toLocalDateKey(new Date()));
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    const timer = setInterval(refresh, 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  return key;
}
