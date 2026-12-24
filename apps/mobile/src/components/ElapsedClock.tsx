import { useEffect, useState } from 'react';
import { Text } from 'react-native';

/** 754,000 ms → "12:34"; an hour or more → "1:02:05". */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** The workout clock. It ticks on its own, so the rest of the workout screen isn't redrawn every second. */
export function ElapsedClock({ startedAt, className }: { startedAt: number | null; className?: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <Text className={className}>{formatElapsed(startedAt ? now - startedAt : 0)}</Text>;
}
