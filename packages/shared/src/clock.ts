/** Typed times of day ("18:30") and local dates, for moving or adding past workouts. */

/**
 * Typed time → minutes after midnight. With a separator it's h:mm ("18:30", "7.05"); plain digits fill from the right,
 * because the number keyboard has no colon ("1830" → 18:30, "705" → 7:05, "9" → 9:00). Invalid → null.
 */
export function parseClock(text: string): number | null {
  const t = text.trim();
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(t) ?? /^(\d{1,2})(\d{2})$/.exec(t) ?? /^(\d{1,2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Epoch ms → "18:30" in local time. */
export function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Local day ('YYYY-MM-DD') and minutes after midnight → epoch ms. */
export function localTime(dateKey: string, minutes: number): number {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60).getTime();
}
