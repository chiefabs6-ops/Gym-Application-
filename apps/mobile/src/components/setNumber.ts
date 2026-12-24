import { setRowSchema } from '@gym/shared';

/** False when the database would refuse the value (e.g. a weight over 2,000 kg from a missed decimal point). */
export const fitsSet = (column: 'weight_kg' | 'reps' | 'duration_s' | 'distance_m', value: number | null) =>
  setRowSchema.shape[column].safeParse(value).success;

/**
 * Parses a typed set number (comma or dot decimals). Negatives are rejected (null) unless `allowMinus`
 * is set: the assisted-bodyweight weight column is headed "−KG", so users type "-20" (or the Unicode
 * minus "−20") and we store 20 (the assistance amount, always positive).
 */
export function parseSetNumber(s: string, allowMinus = false): number | null {
  let t = s.trim();
  if (allowMinus && (t.startsWith('-') || t.startsWith('\u2212'))) t = t.slice(1).trim();
  const n = Number(t.replace(',', '.'));
  return t === '' || !Number.isFinite(n) || n < 0 ? null : n;
}
