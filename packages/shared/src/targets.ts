import { z } from 'zod';

/**
 * Daily calorie and macro targets (ROADMAP 2.15, spec §8). Maintenance = Mifflin-St Jeor × activity; the goal's
 * weekly rate moves it by 7,700 kcal per kg. Protein from bodyweight, fat a share of calories, carbs the rest, so the
 * macros always add up to the calorie target. Calories never go below the minimum for the user's sex.
 */

export const SEXES = ['male', 'female'] as const;
export type Sex = (typeof SEXES)[number];

export const ACTIVITY_LEVELS = ['sedentary', 'light', 'moderate', 'very', 'extra'] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];
export const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very: 1.725,
  extra: 1.9,
};
export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentary',
  light: 'Light',
  moderate: 'Moderate',
  very: 'Very active',
  extra: 'Extra active',
};

export const GOAL_KINDS = ['lose', 'maintain', 'gain'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export const LOSE_RATES_KG = [0.25, 0.5, 0.75, 1] as const;
export const GAIN_RATES_KG = [0.25, 0.5] as const;

export const KCAL_PER_KG = 7700;
export const MIN_KCAL: Record<Sex, number> = { female: 1200, male: 1500 };
export const PROTEIN_G_PER_KG = 2.0;
export const FAT_SHARE = 0.25;
export const FAT_SHARE_LOW = 0.125;

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const bodyProfileSchema = z.object({
  birth_date: dateKey,
  sex: z.enum(SEXES),
  height_cm: z.number().min(100).max(250),
  activity: z.enum(ACTIVITY_LEVELS),
});
export type BodyProfile = z.infer<typeof bodyProfileSchema>;

export const goalSchema = z.object({
  kind: z.enum(GOAL_KINDS),
  /** 0 for maintain. */
  rate_kg_per_week: z.number().min(0).max(1),
});
export type Goal = z.infer<typeof goalSchema>;

/** The most a target can be set to by hand. */
export const TARGET_MAX = { kcal: 10_000, protein_g: 1000, carbs_g: 2000, fat_g: 1000 } as const;
export const targetsSchema = z.object({
  kcal: z.number().min(0),
  protein_g: z.number().min(0),
  carbs_g: z.number().min(0),
  fat_g: z.number().min(0),
});
export type Targets = z.infer<typeof targetsSchema>;
export type TargetOverrides = Partial<Targets>;

/** Hand-edited targets, read one by one: a bad number is dropped on its own and never takes the others with it. */
const targetOverridesSchema = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((saved) => {
    const out: TargetOverrides = {};
    for (const key of Object.keys(TARGET_MAX) as (keyof Targets)[]) {
      const v = targetsSchema.shape[key].max(TARGET_MAX[key]).safeParse(saved[key]);
      if (v.success) out[key] = v.data;
    }
    return out;
  });

const historyEntrySchema = z.object({ from_date: dateKey, targets: targetsSchema });
/** Same for the dated history: only the broken entries go. */
const targetHistorySchema = z
  .array(z.unknown())
  .catch([])
  .transform((list) => list.flatMap((h) => historyEntrySchema.safeParse(h).data ?? []));

/** Stored in `users.preferences.nutrition`. `history` records the targets in effect from each date. */
export const nutritionSettingsSchema = z.object({
  profile: bodyProfileSchema,
  goal: goalSchema,
  overrides: targetOverridesSchema,
  history: targetHistorySchema,
  last_prompt_at: z.number().nullable().catch(null),
  weight_at_last_calc: z.number().nullable().catch(null),
  /** Measured maintenance the user chose to use (see maintenance.ts); null = the formula. */
  maintenance_kcal: z.number().min(500).max(10_000).nullable().catch(null),
  /** When the offer to use the measured maintenance was last answered (any answer), so it doesn't come back for a while. */
  maintenance_dismissed_at: z.number().nullable().catch(null),
});
export type NutritionSettings = z.infer<typeof nutritionSettingsSchema>;

export function ageOn(birthDate: string, onDateKey: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDateKey.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export function bmrMifflinStJeor(p: { sex: Sex; weight_kg: number; height_cm: number; age: number }): number {
  return 10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
}

const macroKcal = (protein: number, carbs: number, fat: number) => 4 * protein + 4 * carbs + 9 * fat;

/**
 * Splits `kcal` into macros that add up to it. `fixed` macros stay (together they must fit in `kcal`); of the rest,
 * carbs take what is left, then fat gives way (25% → 12.5% → less), and protein only when nothing else is left to give.
 */
function split(kcal: number, wantProtein: number, fixed: Partial<Omit<Targets, 'kcal'>>): Omit<Targets, 'kcal'> {
  const room = kcal - macroKcal(fixed.protein_g ?? 0, fixed.carbs_g ?? 0, fixed.fat_g ?? 0);
  if (fixed.carbs_g !== undefined && fixed.fat_g !== undefined) {
    return { protein_g: fixed.protein_g ?? Math.round(room / 4), carbs_g: fixed.carbs_g, fat_g: fixed.fat_g };
  }
  const protein = fixed.protein_g ?? Math.min(wantProtein, Math.floor(room / 4));
  const left = fixed.protein_g !== undefined ? room : room - 4 * protein;
  if (fixed.fat_g !== undefined) return { protein_g: protein, carbs_g: Math.round(left / 4), fat_g: fixed.fat_g };
  if (fixed.carbs_g !== undefined) return { protein_g: protein, carbs_g: fixed.carbs_g, fat_g: Math.round(left / 9) };
  const fat = [FAT_SHARE, FAT_SHARE_LOW].map((share) => Math.round((kcal * share) / 9)).find((g) => 9 * g <= left);
  if (fat === undefined) return { protein_g: protein, carbs_g: 0, fat_g: Math.round(left / 9) };
  return { protein_g: protein, carbs_g: Math.round((left - 9 * fat) / 4), fat_g: fat };
}

/** `measuredKcal`: measured maintenance to use instead of the formula. The minimum calories always stay in force. */
export function calculateTargets(
  profile: BodyProfile,
  goal: Goal,
  weightKg: number,
  onDateKey: string,
  measuredKcal: number | null = null,
): Targets {
  const bmr = bmrMifflinStJeor({ sex: profile.sex, weight_kg: weightKg, height_cm: profile.height_cm, age: ageOn(profile.birth_date, onDateKey) });
  const sign = goal.kind === 'lose' ? -1 : goal.kind === 'gain' ? 1 : 0;
  const dailyDelta = (sign * goal.rate_kg_per_week * KCAL_PER_KG) / 7;
  const maintenance = measuredKcal ?? bmr * ACTIVITY_MULTIPLIER[profile.activity];
  const kcal = Math.max(MIN_KCAL[profile.sex], Math.round(maintenance + dailyDelta));
  return { kcal, ...split(kcal, Math.round(PROTEIN_G_PER_KG * weightKg), {}) };
}

/**
 * Applies hand edits. Calories edited → the non-edited macros are recalculated from them. A macro edited → it stays,
 * and the others make room (carbs first, then fat, then protein). All three macros edited, or edited ones that alone
 * come to more than the calories (the target dropped after a weigh-in) → calories follow them.
 */
export function resolveTargets(calculated: Targets, overrides: TargetOverrides, ctx: { sex: Sex; weight_kg: number }): Targets {
  const { protein_g: p, carbs_g: c, fat_g: f } = overrides;
  const edited = macroKcal(p ?? 0, c ?? 0, f ?? 0);
  const kcal = overrides.kcal !== undefined ? Math.max(MIN_KCAL[ctx.sex], overrides.kcal) : calculated.kcal;
  if ((p !== undefined && c !== undefined && f !== undefined) || edited > kcal) {
    return { kcal: edited, protein_g: p ?? 0, carbs_g: c ?? 0, fat_g: f ?? 0 };
  }
  return { kcal, ...split(kcal, Math.round(PROTEIN_G_PER_KG * ctx.weight_kg), { protein_g: p, carbs_g: c, fat_g: f }) };
}

export type OverrideCheck = { ok: true } | { ok: false; kcal: number; min: number } | { ok: false; kcal: number; max: number };

/**
 * Whether hand-edited macros can work; if not, the edit is rejected with a message. All three edited: their calories
 * must be from the minimum up to the most a target can be. One or two edited: they must fit in `kcalTarget`.
 */
export function checkMacroOverrides(overrides: TargetOverrides, sex: Sex, kcalTarget?: number): OverrideCheck {
  const { protein_g: p, carbs_g: c, fat_g: f } = overrides;
  const kcal = macroKcal(p ?? 0, c ?? 0, f ?? 0);
  const all = p !== undefined && c !== undefined && f !== undefined;
  if (all && kcal < MIN_KCAL[sex]) return { ok: false, kcal, min: MIN_KCAL[sex] };
  const max = all ? TARGET_MAX.kcal : kcalTarget;
  return max !== undefined && kcal > max ? { ok: false, kcal, max } : { ok: true };
}

/* ───────────────────────────── Height units (imperial body details) ───────────────────────────── */

const CM_PER_INCH = 2.54;
export const feetInchesToCm = (feet: number, inches: number) => (feet * 12 + inches) * CM_PER_INCH;
export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const total = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(total / 12), inches: total % 12 };
}

/** Maintenance calories (Mifflin-St Jeor × activity), shown with the targets so the maths is visible. */
export const maintenanceKcal = (profile: BodyProfile, weightKg: number, onDateKey: string) =>
  Math.round(
    bmrMifflinStJeor({ sex: profile.sex, weight_kg: weightKg, height_cm: profile.height_cm, age: ageOn(profile.birth_date, onDateKey) }) *
      ACTIVITY_MULTIPLIER[profile.activity],
  );
