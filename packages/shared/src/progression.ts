import { lbToKg, type Equipment, type SetType, type UnitSystem } from './domain';
import type { TemplateExercise } from './tables';
import type { TrackingType } from './tracking';

/**
 * "Try a heavier weight": when every working set last time reached the top of the target, the next step up is offered.
 * It is only ever a suggestion with its reason; nothing changes until the user taps Use.
 */

/** Smallest and largest step that can be chosen per exercise (kg). */
export const STEP_KG_MIN = 0.25;
export const STEP_KG_MAX = 20;
/** A step above this share of the weight is a big jump, so one more rep is asked first. */
const BIG_STEP = 0.05;

/** The step used until the user picks one for an exercise. */
export function defaultStepKg(equipment: Equipment, unit: UnitSystem): number {
  if (unit === 'imperial') return lbToKg(5);
  return equipment === 'dumbbell' ? 2 : 2.5;
}

interface DoneSet {
  weight_kg: number | null;
  reps: number | null;
  set_type: SetType;
}

export interface LoadSuggestion {
  weight_kg: number;
  /** What it is based on: "you did 3 × 12 at 60 kg". `reps` = the lowest of the sets. */
  sets: number;
  reps: number;
  from_kg: number;
}

const isWorking = (s: { set_type: SetType }) => s.set_type !== 'warmup' && s.set_type !== 'drop';

/** Reps to reach before going heavier: the top of the range, the fixed reps, or the reps all working sets share. */
export function repTargetOf(te: Pick<TemplateExercise, 'sets' | 'rep_max' | 'target_reps'>): number | null {
  if (te.sets && te.sets.length > 0) {
    const reps = new Set(te.sets.filter(isWorking).map((s) => s.reps));
    const [only] = [...reps];
    // Empty reps in every set: the range on the exercise is the target ("Customise sets" keeps it there).
    return reps.size === 1 ? (only ?? te.rep_max) : null;
  }
  return te.rep_max ?? te.target_reps;
}

/**
 * Whether a suggestion belongs to the sets on screen. Their boxes must still hold the weight it is based on, so a
 * lighter back-off set never gets the heavy set's advice and a heavier weight the user typed is never lowered. At
 * least as many sets as now were done last time, and none is ticked yet.
 * `onlyPlace`: the exercise is in this workout once. If not, empty boxes can belong to another place's numbers.
 */
export function suggestionFits(
  s: LoadSuggestion,
  sets: readonly { weight_kg: number | null; set_type: SetType; is_completed: number | boolean }[],
  onlyPlace: boolean,
): boolean {
  const working = sets.filter(isWorking);
  return (
    working.length > 0 &&
    s.sets >= working.length &&
    working.every(
      (x) =>
        !x.is_completed &&
        (x.weight_kg === null ? onlyPlace || s.from_kg === 0 : Math.abs(x.weight_kg - s.from_kg) < 0.01),
    )
  );
}

export function suggestLoad(p: {
  type: TrackingType;
  repTarget: number | null;
  last: readonly DoneSet[];
  stepKg: number;
}): LoadSuggestion | null {
  if (p.type !== 'weight_reps' && p.type !== 'weighted_bodyweight') return null;
  if (!p.repTarget || p.stepKg <= 0) return null;
  const working = p.last.filter(isWorking);
  if (working.length === 0) return null;
  const from = working[0]!.weight_kg ?? 0;
  if (p.type === 'weight_reps' && from <= 0) return null;
  if (working.some((s) => Math.abs((s.weight_kg ?? 0) - from) > 0.01)) return null;
  const reps = Math.min(...working.map((s) => s.reps ?? 0));
  const needed = p.repTarget + (p.stepKg > from * BIG_STEP + 1e-9 ? 1 : 0);
  if (reps < needed) return null;
  return { weight_kg: from + p.stepKg, sets: working.length, reps, from_kg: from };
}
