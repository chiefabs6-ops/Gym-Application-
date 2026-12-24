import { DEFAULT_EXERCISES } from './exercises';
import type { TrackingType } from './tracking';

/**
 * Starter plan generator: fixed rules, no AI, nothing sent anywhere. Same answers, same plan. The rules and their
 * sources are in docs/superpowers/specs/2026-12-24-plan-generator-design.md §4; change them there first.
 */
export const SPLITS = ['full_body', 'upper_lower', 'push_pull_legs'] as const;
export type Split = (typeof SPLITS)[number];

export interface GeneratorInput {
  split: Split;
  days: 2 | 3 | 4 | 6;
  level: 'new' | 'some';
  goal: 'general' | 'muscle' | 'strength';
  equipment: 'gym' | 'dumbbells' | 'none';
  minutes: 30 | 45 | 60;
}

export const SLOTS = [
  'squat',
  'hinge',
  'single_leg',
  'leg_curl',
  'push_flat',
  'push_up',
  'pull_row',
  'pull_down',
  'shoulders',
  'biceps',
  'triceps',
  'calves',
  'core',
] as const;
export type Slot = (typeof SLOTS)[number];

export interface GeneratedExercise {
  exercise_id: string;
  slot: Slot;
  sets: number;
  /** 0 for timed exercises (see duration_s). */
  rep_min: number;
  rep_max: number;
  rest_seconds: number;
  /** Seconds to hold, for timed exercises; null = reps. */
  duration_s: number | null;
  why: string;
}
export interface GeneratedDay {
  name: string;
  /** Estimated length. Can be above the chosen time when only the main lifts are left. */
  minutes: number;
  exercises: GeneratedExercise[];
}
export interface GeneratedPlan {
  name: string;
  days: GeneratedDay[];
  /** Things to know about this plan, shown on the review page. */
  notes: string[];
}

export const SPLIT_LABELS: Record<Split, string> = {
  full_body: 'Full body',
  upper_lower: 'Upper / Lower',
  push_pull_legs: 'Push / Pull / Legs',
};

const VALID_DAYS: Record<Split, readonly GeneratorInput['days'][]> = {
  full_body: [2, 3],
  upper_lower: [4],
  push_pull_legs: [3, 6],
};
export const validDays = (split: Split): readonly GeneratorInput['days'][] => VALID_DAYS[split];

/* ───────────────────────────── Exercises ───────────────────────────── */

const gid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TRACKING = new Map(DEFAULT_EXERCISES.map((e) => [e.id, e.tracking_type]));
const typeOf = (id: string): TrackingType => TRACKING.get(id) ?? 'weight_reps';

/** First choice per slot: gym for new lifters, gym for others, dumbbells and a bench, no equipment. null = no such lift. */
const PICKS: Record<Slot, readonly [number, number, number | null, number | null]> = {
  squat: [16, 15, 57, 68],
  hinge: [60, 18, 60, 69],
  single_leg: [17, 50, 49, null],
  leg_curl: [52, 19, null, null],
  push_flat: [58, 1, 47, 4],
  push_up: [42, 9, 41, null],
  pull_row: [27, 6, 48, 70],
  pull_down: [7, 7, null, 39],
  shoulders: [10, 38, 10, null],
  biceps: [28, 11, 12, null],
  triceps: [43, 13, null, null],
  calves: [21, 21, null, null],
  core: [22, 23, 22, 71],
};

/** What each lift in "Swap" needs. A gym has everything; "dumbbells" has no bands, "none" has a band. */
type Need = 'gym' | 'dumbbells' | 'band' | 'nothing';
const OPTIONS: Record<Slot, Partial<Record<Need, readonly number[]>>> = {
  squat: { gym: [16, 15, 51], dumbbells: [57], nothing: [68] },
  hinge: { gym: [18, 5, 20, 67], dumbbells: [60], nothing: [69] },
  single_leg: { gym: [17], dumbbells: [50, 49] },
  leg_curl: { gym: [52, 19] },
  push_flat: { gym: [58, 1, 34, 46], dumbbells: [47, 2], nothing: [4] },
  push_up: { gym: [42, 9], dumbbells: [41] },
  pull_row: { gym: [27, 59, 6], dumbbells: [48], band: [70] },
  pull_down: { gym: [7, 56, 54, 8], band: [39] },
  shoulders: { gym: [38, 53], dumbbells: [10, 40], band: [39] },
  biceps: { gym: [28, 62, 29], dumbbells: [11, 12] },
  triceps: { gym: [43, 13, 61, 14, 44] },
  calves: { gym: [21, 65] },
  core: { gym: [23, 66], nothing: [22, 71] },
};
const HAS: Record<GeneratorInput['equipment'], readonly Need[]> = {
  gym: ['gym', 'dumbbells', 'band', 'nothing'],
  dumbbells: ['dumbbells', 'nothing'],
  none: ['band', 'nothing'],
};

/** Exercise ids that can take a slot with this equipment (for "Swap"). */
export const alternatives = (slot: Slot, equipment: GeneratorInput['equipment']): string[] =>
  HAS[equipment].flatMap((need) => (OPTIONS[slot][need] ?? []).map(gid));

function pick(slot: Slot, input: GeneratorInput): string | null {
  const column = input.equipment === 'gym' ? (input.level === 'new' ? 0 : 1) : input.equipment === 'dumbbells' ? 2 : 3;
  const n = PICKS[slot][column];
  return n === null || n === undefined ? null : gid(n);
}

/* ───────────────────────────── Days ───────────────────────────── */

/** A list means "the first one there is a lift for". */
type Wish = Slot | readonly Slot[];
interface DayRule {
  name: string;
  always: readonly Wish[];
  ifTime: readonly Slot[];
}

const DAYS: Record<Split, readonly DayRule[]> = {
  full_body: [
    { name: 'Full body A', always: ['squat', 'push_flat', 'pull_row'], ifTime: ['hinge', 'core', 'biceps'] },
    {
      name: 'Full body B',
      always: ['hinge', ['push_up', 'push_flat'], ['pull_down', 'pull_row']],
      ifTime: ['single_leg', 'core', 'triceps'],
    },
  ],
  upper_lower: [
    { name: 'Upper A', always: ['push_flat', 'pull_row', 'push_up', 'pull_down'], ifTime: ['shoulders', 'biceps', 'triceps'] },
    { name: 'Lower A', always: ['squat', 'hinge'], ifTime: ['leg_curl', 'single_leg', 'calves', 'core'] },
    { name: 'Upper B', always: ['push_up', 'pull_down', 'push_flat', 'pull_row'], ifTime: ['shoulders', 'biceps', 'triceps'] },
    { name: 'Lower B', always: ['hinge', 'squat'], ifTime: ['leg_curl', 'single_leg', 'calves', 'core'] },
  ],
  push_pull_legs: [
    { name: 'Push', always: ['push_flat', 'push_up'], ifTime: ['shoulders', 'triceps'] },
    { name: 'Pull', always: ['pull_row', 'pull_down'], ifTime: ['biceps', 'core'] },
    { name: 'Legs', always: ['squat', 'hinge'], ifTime: ['leg_curl', 'single_leg', 'calves'] },
  ],
};

type Group = 'legs' | 'push' | 'pull';
const GROUPS: Record<Group, readonly Slot[]> = {
  legs: ['squat', 'hinge', 'single_leg', 'leg_curl'],
  push: ['push_flat', 'push_up'],
  pull: ['pull_row', 'pull_down'],
};
const MAIN: ReadonlySet<Slot> = new Set(['squat', 'hinge', 'push_flat', 'push_up', 'pull_row', 'pull_down']);

const WHY: Record<Slot, string> = {
  squat: 'Works the front of your thighs and your glutes.',
  hinge: 'Works the back of your thighs and your glutes.',
  single_leg: 'Extra work for your legs.',
  leg_curl: 'Extra work for the back of your thighs.',
  push_flat: 'The main push: chest, shoulders and triceps.',
  push_up: 'Pushing overhead: shoulders and triceps.',
  pull_row: 'The main pull: your upper back and biceps.',
  pull_down: 'A second pull for your back.',
  shoulders: 'Extra work for the sides of your shoulders.',
  biceps: 'Extra work for the front of your arms.',
  triceps: 'Extra work for the back of your arms.',
  calves: 'Works your lower legs.',
  core: 'Keeps your middle strong and steady.',
};
/** Where a lift fills a slot in another way than most do. */
const WHY_ALSO: Partial<Record<Slot, Record<string, string>>> = {
  pull_down: { [gid(39)]: 'Works the back of your shoulders and your upper back.' },
  shoulders: {
    [gid(39)]: 'Extra work for the back of your shoulders.',
    [gid(40)]: 'Extra work for the back of your shoulders.',
    [gid(53)]: 'Extra work for the back of your shoulders.',
  },
};

const MIN_WEEKLY_SETS = 4;
const MAX_WEEKLY_SETS = 20;
const MAX_SETS = 5;
const HOLD_SECONDS = 30;
const WARMUP_SECONDS = 5 * 60;
const SET_SECONDS = 45;

/** Reps for a slot. Strength reps (6–8) only where there is a weight to choose; without one, harder isn't possible. */
function repsFor(slot: Slot, goal: GeneratorInput['goal'], type: TrackingType): Pick<GeneratedExercise, 'rep_min' | 'rep_max' | 'duration_s'> {
  if (type === 'duration') return { rep_min: 0, rep_max: 0, duration_s: HOLD_SECONDS };
  if (!MAIN.has(slot)) return { rep_min: 10, rep_max: 15, duration_s: null };
  const heavy = goal === 'strength' && type !== 'reps_only';
  return { rep_min: heavy ? 6 : 8, rep_max: heavy ? 8 : 12, duration_s: null };
}

const build = (slot: Slot, id: string, sets: number, goal: GeneratorInput['goal']): GeneratedExercise => ({
  exercise_id: id,
  slot,
  sets,
  ...repsFor(slot, goal, typeOf(id)),
  rest_seconds: MAIN.has(slot) ? 120 : 90,
  why: WHY_ALSO[slot]?.[id] ?? WHY[slot],
});

/** The same place in the plan with another exercise ("Swap"): sets stay, reps or time follow the new exercise. */
export const swapExercise = (e: GeneratedExercise, id: string, goal: GeneratorInput['goal']): GeneratedExercise =>
  build(e.slot, id, e.sets, goal);

const secondsOf = (list: readonly GeneratedExercise[]) =>
  WARMUP_SECONDS + list.reduce((s, e) => s + e.sets * (SET_SECONDS + e.rest_seconds), 0);

/** Estimated length in whole minutes: warm-up, then every set with its rest. */
export const estimatedMinutes = (list: readonly GeneratedExercise[]) => Math.round(secondsOf(list) / 60);

/** Sets a week for legs, push and pull. The days run as a rotation, so each comes up `days / plan.days` times a week. */
export function weeklySets(plan: Pick<GeneratedPlan, 'days'>, input: Pick<GeneratorInput, 'days'>): Record<Group, number> {
  const times = input.days / plan.days.length;
  const count = (group: Group) =>
    plan.days.reduce((s, d) => s + d.exercises.filter((e) => GROUPS[group].includes(e.slot)).reduce((n, e) => n + e.sets, 0), 0) * times;
  return { legs: count('legs'), push: count('push'), pull: count('pull') };
}

export function generatePlan(asked: GeneratorInput): GeneratedPlan {
  // Days that don't go with the split (a stale answer) fall back to its lowest.
  const input: GeneratorInput = VALID_DAYS[asked.split].includes(asked.days) ? asked : { ...asked, days: VALID_DAYS[asked.split][0]! };
  const sets = input.level === 'new' && input.days >= 3 ? 2 : 3;

  const days = DAYS[input.split].map((rule) => {
    const always = rule.always.flatMap((wish) => {
      const slot = (typeof wish === 'string' ? [wish] : wish).find((s) => pick(s, input) !== null);
      return slot ? [build(slot, pick(slot, input)!, sets, input.goal)] : [];
    });
    const extra = rule.ifTime.flatMap((slot) => {
      const id = pick(slot, input);
      return id === null ? [] : [build(slot, id, sets, input.goal)];
    });
    return { name: rule.name, always, extra };
  });
  const sum = () => weeklySets({ days: days.map((d) => ({ name: d.name, minutes: 0, exercises: [...d.always, ...d.extra] })) }, input);

  // The minimum has to be met by the lifts that always stay.
  for (const group of Object.keys(GROUPS) as Group[]) {
    const lifts = days.flatMap((d) => d.always).filter((e) => GROUPS[group].includes(e.slot));
    const times = input.days / days.length;
    while (lifts.reduce((s, e) => s + e.sets, 0) * times < MIN_WEEKLY_SETS) {
      const least = lifts.filter((e) => e.sets < MAX_SETS).sort((a, b) => a.sets - b.sets)[0];
      if (!least) break;
      least.sets += 1;
    }
  }

  // Fit the time: the last extras go first.
  for (const d of days) {
    while (d.extra.length > 0 && secondsOf([...d.always, ...d.extra]) > input.minutes * 60) d.extra.pop();
  }

  // Never more than the maximum: the extras give way, first a set each, then as a whole.
  for (const group of Object.keys(GROUPS) as Group[]) {
    while (sum()[group] > MAX_WEEKLY_SETS) {
      const extras = days.flatMap((d) => d.extra.map((e) => ({ d, e }))).filter((x) => GROUPS[group].includes(x.e.slot));
      const trim = [...extras].reverse().sort((a, b) => b.e.sets - a.e.sets)[0];
      if (!trim) break;
      if (trim.e.sets > 2) trim.e.sets -= 1;
      else trim.d.extra.splice(trim.d.extra.indexOf(trim.e), 1);
    }
  }

  const planned = days.map(({ name, always, extra }) => {
    const exercises = [...always, ...extra];
    return { name, minutes: estimatedMinutes(exercises), exercises };
  });
  return { name: `${SPLIT_LABELS[input.split]}, ${input.days} days a week`, days: planned, notes: notesFor(planned, input) };
}

function notesFor(days: readonly GeneratedDay[], input: GeneratorInput): string[] {
  const notes = ['Pick a weight you could lift about 15 times, and stop at the reps shown.'];
  if (input.equipment === 'none') notes[0] = 'Stop with 2–3 good reps left. You don’t need to go to failure.';
  if (input.split === 'push_pull_legs' && input.days === 3) {
    notes.push('Each muscle is trained once a week. Full body trains everything twice.');
  }
  if (input.days >= 4) {
    notes.push(
      `With ${input.days} days a week, some workouts are on back-to-back days. They train different muscles, so follow the order and rest a day whenever you need one.`,
    );
  }
  if (input.equipment === 'none' && days.some((d) => d.exercises.length < 3)) {
    notes.push('Some days are short, because few exercises work without equipment. Full body gives you more per workout.');
  }
  if (days.some((d) => d.minutes > input.minutes)) {
    notes.push(`The main lifts alone take longer than ${input.minutes} minutes on some days. The time is shown per day.`);
  }
  return notes;
}
