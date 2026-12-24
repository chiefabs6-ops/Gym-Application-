import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { rolledLogDate, toLocalDateKey } from '@gym/shared';

/** The day a food screen logs to: the one it was opened for, moved on if it was left open overnight (rolledLogDate). */
export function useLogDate(param: unknown): string {
  const [openedAt] = useState(() => new Date());
  const opened = typeof param === 'string' ? param : toLocalDateKey(openedAt);
  const [date, setDate] = useState(opened);
  useEffect(() => {
    const refresh = () => setDate(rolledLogDate(opened, openedAt, new Date()));
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    const timer = setInterval(refresh, 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [opened, openedAt]);
  return date;
}
