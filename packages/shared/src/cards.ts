import { MUSCLE_GROUPS, type MuscleGroup, type SetType } from './domain';
import { RECORD_KINDS, type PRKind } from './pr';
import type { TrackingType } from './tracking';

/**
 * Card look (ROADMAP 2.17, plan docs/superpowers/plans/2026-12-24-card-look.md): the rules of the collecting game.
 * Copies, levels and records are worked out from the logged workouts, never stored. Only the surprise cards are
 * stored (`workout_sessions.card_draws`), because chance can't be worked out again.
 */

export const LOOKS = ['classic', 'cards'] as const;
export type Look = (typeof LOOKS)[number];
export const CARD_EFFECTS = ['full', 'simple'] as const;
export type CardEffects = (typeof CARD_EFFECTS)[number];
export const PACK_OPENINGS = ['full', 'quick', 'off'] as const;
export type PackOpeningMode = (typeof PACK_OPENINGS)[number];

/* ───────────────────────────── Levels ───────────────────────────── */

export const CARD_LEVELS = ['bronze', 'silver', 'gold', 'foil', 'black'] as const;
export type CardLevel = (typeof CARD_LEVELS)[number];
/** Copies needed for each level (Daniel, 2026-12-24). */
export const LEVEL_COPIES: Record<CardLevel, number> = { bronze: 1, silver: 5, gold: 15, foil: 40, black: 100 };
export const LEVEL_LABELS: Record<CardLevel, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', foil: 'Foil', black: 'Black' };

/** null = you don't have the card yet. */
export function cardLevel(copies: number): CardLevel | null {
  let level: CardLevel | null = null;
  for (const l of CARD_LEVELS) if (copies >= LEVEL_COPIES[l]) level = l;
  return level;
}

/** The level after this one and the copies it needs; null at the top. */
export function nextCardLevel(copies: number): { level: CardLevel; copies: number } | null {
  const level = CARD_LEVELS.find((l) => copies < LEVEL_COPIES[l]);
  return level ? { level, copies: LEVEL_COPIES[level] } : null;
}

/** One copy per exercise and workout: every working set ticked, and at least one. Warm-ups don't matter. */
export function earnsCopy(sets: readonly { set_type: SetType; is_completed: boolean | number }[]): boolean {
  const working = sets.filter((s) => s.set_type !== 'warmup');
  return working.length > 0 && working.every((s) => !!s.is_completed);
}

/** What a Record card shows: the first record of the exercise's type (est. 1RM, most reps, longest, furthest, …). */
export const cardRecordKind = (type: TrackingType): PRKind => RECORD_KINDS[type][0]!;

/* ───────────────────────────── Surprise cards ───────────────────────────── */

export const MAX_CARD_DRAWS = 3;

/**
 * A card you don't have yet, from the muscles you trained if there is one; else any card you don't have; else a copy
 * of one you have fewest of. `random` is 0 ≤ r < 1. null only when there are no cards at all.
 */
export function pickSurprise(
  cards: readonly { id: string; muscle: MuscleGroup; copies: number }[],
  trained: ReadonlySet<MuscleGroup>,
  random: () => number = Math.random,
): string | null {
  const from = (list: readonly { id: string }[]) => (list.length ? list[Math.floor(random() * list.length)]!.id : null);
  const missing = cards.filter((c) => c.copies === 0);
  if (missing.length > 0) return from(missing.filter((c) => trained.has(c.muscle))) ?? from(missing);
  const fewest = Math.min(...cards.map((c) => c.copies));
  return from(cards.filter((c) => c.copies === fewest));
}

/* ───────────────────────────── Weekly goals ───────────────────────────── */

export const DEFAULT_WEEK_DAYS = 3;

export interface WeekGoals {
  days: { done: number; target: number; reached: boolean };
  volume: { kg: number; lastKg: number; reached: boolean };
}

/** `lastKg` 0 = nothing to beat last week, so that goal can't be reached. */
export function weekGoals(workouts: number, volumeKg: number, lastWeekKg: number, targetDays: number | null): WeekGoals {
  const target = Math.max(1, targetDays ?? DEFAULT_WEEK_DAYS);
  return {
    days: { done: workouts, target, reached: workouts >= target },
    volume: { kg: volumeKg, lastKg: lastWeekKg, reached: lastWeekKg > 0 && volumeKg > lastWeekKg },
  };
}

/** Surprise cards a finished workout brings: one, plus one for each weekly goal that this workout reached. */
export const drawCount = (before: WeekGoals, after: WeekGoals): number =>
  Math.min(MAX_CARD_DRAWS, 1 + Number(after.days.reached && !before.days.reached) + Number(after.volume.reached && !before.volume.reached));

/* ───────────────────────────── Food days ───────────────────────────── */

export type DayMetal = 'bronze' | 'silver' | 'gold';
/** Calories may be this far from the goal, above or below, for Gold. */
export const DAY_KCAL_MARGIN = 0.1;

/** Bronze: logged. Silver: protein reached. Gold: protein reached and calories near the goal. Eating too little never pays. */
export function dayMetal(
  totals: { kcal: number; protein_g: number },
  target: { kcal: number; protein_g: number } | null,
): DayMetal | null {
  if (totals.kcal <= 0) return null;
  if (!target || Math.round(totals.protein_g) < Math.round(target.protein_g)) return 'bronze';
  return Math.abs(totals.kcal - target.kcal) <= target.kcal * DAY_KCAL_MARGIN ? 'gold' : 'silver';
}

/* ───────────────────────────── Packs ───────────────────────────── */

export const PACK_COLOURS = ['red', 'blue', 'amber', 'green', 'plum', 'steel'] as const;
export type PackColour = (typeof PACK_COLOURS)[number];
export const PACK_COLOUR_LABELS: Record<PackColour, string> = { red: 'Red', blue: 'Blue', amber: 'Amber', green: 'Green', plum: 'Plum', steel: 'Steel' };

/** Pack pictures and Japanese names go by what the routine trains. */
export const PACK_KINDS = ['push', 'pull', 'legs', 'cardio'] as const;
export type PackKind = (typeof PACK_KINDS)[number];
const KIND_WORDS: Record<PackKind, RegExp> = {
  push: /\bpush\b/i,
  pull: /\bpull\b/i,
  legs: /\blegs?\b/i,
  cardio: /\b(cardio|conditioning|run(ning)?)\b/i,
};
const KIND_COLOUR: Record<PackKind, PackColour> = { push: 'red', pull: 'blue', legs: 'amber', cardio: 'green' };
export const PACK_KANA: Record<PackKind, string> = { push: 'プッシュ', pull: 'プル', legs: '脚トレ', cardio: '有酸素' };

/** Looks at the routine's own name first, then at its plan day. */
export function packKind(title: string, planDay?: string | null): PackKind | null {
  for (const text of [title, planDay ?? '']) {
    const kind = PACK_KINDS.find((k) => KIND_WORDS[k].test(text));
    if (kind) return kind;
  }
  return null;
}

/** The chosen colour, else the one of its kind, else always the same one for the same name. */
export function packColour(stored: string | null | undefined, title: string, planDay?: string | null): PackColour {
  if (stored && (PACK_COLOURS as readonly string[]).includes(stored)) return stored as PackColour;
  const kind = packKind(title, planDay);
  if (kind) return KIND_COLOUR[kind];
  let sum = 0;
  for (const ch of title.trim().toLowerCase()) sum = (sum * 31 + ch.codePointAt(0)!) % 9973;
  return PACK_COLOURS[sum % PACK_COLOURS.length]!;
}

/** Cards are shown by muscle; these belong together. */
export const CARD_SETS: readonly { name: string; muscles: readonly MuscleGroup[] }[] = [
  { name: 'Chest', muscles: ['chest'] },
  { name: 'Back', muscles: ['back'] },
  { name: 'Shoulders', muscles: ['shoulders'] },
  { name: 'Arms', muscles: ['biceps', 'triceps', 'forearms'] },
  { name: 'Legs', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
  { name: 'Core', muscles: ['core'] },
  { name: 'Cardio', muscles: MUSCLE_GROUPS.filter((m) => m === 'cardio' || m === 'full_body') },
];
