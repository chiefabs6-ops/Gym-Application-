import { describe, expect, it } from 'vitest';
import { compareExercise, comparisonText } from '../compare';
import { lbToKg, type SetType } from '../domain';
import { exerciseRecords, exerciseSeries, groupExerciseSessions, type ExerciseSetRow } from '../exerciseHistory';
import { estimateMaintenance } from '../maintenance';
import { addDaysToKey } from '../nutrition';
import { RECORD_KINDS, setMetrics } from '../pr';
import { defaultStepKg, repTargetOf, suggestLoad, suggestionFits } from '../progression';
import { formatWeight } from '../settings';
import { calculateTargets, nutritionSettingsSchema, MIN_KCAL } from '../targets';
import { TRACKING_TYPES } from '../tracking';
import { firstFullWeek, muscleWeeks } from '../trainingStats';

const set = (weight_kg: number | null, reps: number | null, set_type: SetType = 'working') => ({ weight_kg, reps, set_type });
const cardio = (distance_m: number | null, duration_s: number | null) => ({ weight_kg: null, reps: null, set_type: 'working' as const, distance_m, duration_s });

describe('suggestLoad', () => {
  const three = (kg: number | null, ...reps: number[]) => reps.map((r) => set(kg, r));
  const ask = (last: ReturnType<typeof set>[], repTarget: number | null, stepKg = 2.5) => suggestLoad({ type: 'weight_reps', repTarget, last, stepKg });

  it('offers the next step when every set reached the top of the range', () => {
    expect(ask(three(60, 12, 12, 12), 12)).toEqual({ weight_kg: 62.5, sets: 3, reps: 12, from_kg: 60 });
    expect(ask(three(60, 13, 12, 12), 12)).toMatchObject({ reps: 12 });
  });

  it('offers nothing when a set fell short, weights differ, or there is no target', () => {
    expect(ask(three(60, 12, 11, 12), 12)).toBeNull();
    expect(ask([set(60, 12), set(62.5, 12)], 12)).toBeNull();
    expect(ask(three(60, 12, 12, 12), null)).toBeNull();
    expect(ask([], 12)).toBeNull();
    expect(ask(three(null, 12), 12)).toBeNull();
    expect(suggestLoad({ type: 'reps_only', repTarget: 12, last: three(null, 20), stepKg: 2.5 })).toBeNull();
  });

  it('ignores warm-ups and drop sets', () => {
    expect(ask([set(30, 10, 'warmup'), ...three(60, 12, 12), set(40, 8, 'drop')], 12)).toMatchObject({ weight_kg: 62.5, sets: 2 });
  });

  it('asks one more rep when the step is more than 5% of the weight', () => {
    expect(ask(three(10, 12, 12, 12), 12, 2)).toBeNull();
    expect(ask(three(10, 13, 13, 13), 12, 2)).toMatchObject({ weight_kg: 12 });
    expect(ask(three(50, 12), 12)).toMatchObject({ weight_kg: 52.5 }); // exactly 5%
  });

  it('starts adding weight to bodyweight lifts', () => {
    const p = (reps: number) => suggestLoad({ type: 'weighted_bodyweight', repTarget: 8, last: [set(null, reps), set(0, reps)], stepKg: 2.5 });
    expect(p(8)).toBeNull();
    expect(p(9)).toMatchObject({ weight_kg: 2.5, from_kg: 0 });
  });

  it('steps 5 lb for someone who trains in pounds', () => {
    const s = ask(three(lbToKg(135), 10, 10), 10, defaultStepKg('barbell', 'imperial'))!;
    expect(formatWeight(s.weight_kg, 'imperial')).toBe('140 lb');
    expect([defaultStepKg('dumbbell', 'metric'), defaultStepKg('machine', 'metric')]).toEqual([2, 2.5]);
  });

  it('reads the target from a routine', () => {
    const te = { sets: null, rep_max: null, target_reps: null };
    expect(repTargetOf({ ...te, rep_max: 12 })).toBe(12);
    expect(repTargetOf({ ...te, target_reps: 5 })).toBe(5);
    const s = (reps: number | null, set_type: SetType = 'working') => ({ set_type, reps, weight_kg: null, duration_s: null, distance_m: null });
    expect(repTargetOf({ ...te, sets: [s(12, 'warmup'), s(5), s(5)] })).toBe(5);
    expect(repTargetOf({ ...te, sets: [s(5), s(8)] })).toBeNull();
    // "Customise sets" on a range: the sets have no reps of their own, the range stays on the exercise.
    expect(repTargetOf({ ...te, rep_max: 12, sets: [s(null, 'warmup'), s(null), s(null)] })).toBe(12);
    expect(repTargetOf(te)).toBeNull();
  });
});

describe('suggestionFits', () => {
  const heavy = { weight_kg: 102.5, sets: 3, reps: 5, from_kg: 100 };
  const box = (weight_kg: number | null, is_completed = 0, set_type: SetType = 'working') => ({ weight_kg, is_completed, set_type });

  it('shows on the sets it is about, before the first one is ticked', () => {
    expect(suggestionFits(heavy, [box(60, 1, 'warmup'), box(100), box(100), box(100)], true)).toBe(true);
    expect(suggestionFits(heavy, [box(null), box(null), box(null)], true)).toBe(true);
    expect(suggestionFits(heavy, [box(100, 1), box(100), box(100)], true)).toBe(false);
    expect(suggestionFits(heavy, [box(40, 0, 'warmup')], true)).toBe(false);
  });

  it('never puts the heavy weight on a back-off set, or lowers a heavier one', () => {
    expect(suggestionFits(heavy, [box(60), box(60), box(60)], true)).toBe(false); // back-off moved to first place, or alone
    expect(suggestionFits(heavy, [box(null), box(null)], false)).toBe(false); // new back-off slot without a weight yet
    expect(suggestionFits({ ...heavy, from_kg: 60, weight_kg: 62.5 }, [box(80), box(60), box(60)], true)).toBe(false); // fixed numbers
    expect(suggestionFits(heavy, [box(105), box(105), box(105)], true)).toBe(false); // already heavier
  });

  it('needs as many sets last time as planned now', () => {
    expect(suggestionFits({ ...heavy, sets: 1 }, [box(100), box(100), box(100)], true)).toBe(false);
  });

  it('counts no weight as bodyweight', () => {
    expect(suggestionFits({ weight_kg: 2.5, sets: 2, reps: 9, from_kg: 0 }, [box(null), box(0)], false)).toBe(true);
  });
});

describe('compareExercise', () => {
  const text = (...a: Parameters<typeof compareExercise>) => comparisonText(compareExercise(...a), 'metric');

  it('weight and reps', () => {
    expect(text([set(62.5, 5)], [set(60, 8)], 'weight_reps')).toBe('+2.5 kg');
    expect(compareExercise([set(60, 10)], [set(60, 8)], 'weight_reps')).toEqual({ kind: 'up', metric: 'max_reps', delta: 2 });
    expect(text([set(60, 9)], [set(60, 8)], 'weight_reps')).toBe('+1 rep');
    expect(text([set(60, 8), set(40, 20)], [set(60, 8)], 'weight_reps')).toBe('Same as last time'); // 20 reps at 40 don't count at 60
    expect(text([set(57.5, 12)], [set(60, 8)], 'weight_reps')).toBe('+4.5 kg est. 1RM');
    expect(text([set(55, 8)], [set(60, 8)], 'weight_reps')).toBe('−5 kg');
    expect(text([set(60, 6)], [set(60, 8)], 'weight_reps')).toBe('−2 reps');
  });

  it('leaves warm-ups out, and knows a first time', () => {
    expect(text([set(60, 8)], [set(100, 8, 'warmup')], 'weight_reps')).toBe('First time');
    expect(text([set(60, 8)], [], 'weight_reps')).toBe('First time');
  });

  it('never says "First time" about something done before', () => {
    expect(text([cardio(null, 1800)], [cardio(null, 1500)], 'distance_duration')).toBe('+5:00'); // only a time, twice
    expect(text([set(null, 12)], [set(null, 10)], 'weight_reps')).toBe('+2 reps'); // only reps, twice
    expect(text([set(60, 8)], [set(null, 10)], 'weight_reps')).toBe('Can’t be compared');
    expect(text([set(null, null)], [set(null, null)], 'reps_only')).toBe('Can’t be compared');
  });

  it('shows small plates, and no difference that would read as 0', () => {
    expect(text([set(61.25, 8)], [set(60, 8)], 'weight_reps')).toBe('+1.25 kg');
    expect(text([cardio(5003, 1500)], [cardio(5000, 1500)], 'distance_duration')).toBe('Same as last time');
    expect(text([cardio(5000, 1499)], [cardio(5000, 1500)], 'distance_duration')).toBe('Same as last time');
  });

  it('the other ways of logging', () => {
    expect(compareExercise([set(15, 8)], [set(20, 8)], 'assisted_bodyweight')).toMatchObject({ kind: 'up', delta: -5 });
    expect(text([set(15, 8)], [set(20, 8)], 'assisted_bodyweight')).toBe('−5 kg help');
    expect(text([set(25, 8)], [set(20, 8)], 'assisted_bodyweight')).toBe('+5 kg help');
    expect(text([set(5, 6)], [set(null, 10)], 'weighted_bodyweight')).toBe('+5 kg');
    expect(text([set(null, 11)], [set(0, 10)], 'weighted_bodyweight')).toBe('+1 rep');
    expect(text([set(null, 15)], [set(null, 12)], 'reps_only')).toBe('+3 reps');
    expect(text([cardio(null, 75)], [cardio(null, 60)], 'duration')).toBe('+0:15');
    expect(text([cardio(5500, 1800)], [cardio(5000, 1500)], 'distance_duration')).toBe('+0.5 km');
    expect(text([cardio(5000, 1450)], [cardio(5000, 1500)], 'distance_duration')).toBe('0:10 /km faster');
    expect(compareExercise([cardio(3000, 780)], [cardio(5000, 1500)], 'distance_duration')).toMatchObject({ kind: 'up', metric: 'best_pace' });
    expect(compareExercise([cardio(3000, 900)], [cardio(5000, 1500)], 'distance_duration')).toMatchObject({ kind: 'down' });
  });
});

describe('exercise history', () => {
  const row = (session_id: string, start_time: number, s: Partial<ExerciseSetRow>): ExerciseSetRow => ({
    session_id, start_time, title: 'Push', weight_kg: null, reps: null, set_type: 'working', duration_s: null, distance_m: null, ...s,
  });

  it('gives the same bests as setMetrics() for all six ways of logging', () => {
    const sets = [
      { weight_kg: 60, reps: 8, duration_s: 60, distance_m: 1000 },
      { weight_kg: 80, reps: 3, duration_s: 90, distance_m: 5000 },
      { weight_kg: 20, reps: 15, duration_s: 1500, distance_m: 200 },
    ];
    for (const type of TRACKING_TYPES) {
      const [session] = groupExerciseSessions(sets.map((s) => row('a', 1, s)), type);
      for (const kind of RECORD_KINDS[type]) {
        const all = sets.map((s) => setMetrics({ ...s, set_type: 'working' })[kind]!);
        expect(session!.bests[kind], `${type} ${kind}`).toBe(['min_assist', 'best_pace'].includes(kind) ? Math.min(...all) : Math.max(...all));
      }
    }
  });

  it('keeps the first workout that reached a record, newest workout first in the list', () => {
    const rows = [row('new', 300, { weight_kg: 60, reps: 8 }), row('mid', 200, { weight_kg: 60, reps: 8 }), row('old', 100, { weight_kg: 50, reps: 8 }), row('old', 100, { weight_kg: 90, reps: 5, set_type: 'warmup' })];
    const sessions = groupExerciseSessions(rows, 'weight_reps');
    expect(sessions.map((s) => s.session_id)).toEqual(['new', 'mid', 'old']);
    expect(exerciseRecords(sessions, 'weight_reps').find((r) => r.kind === 'max_weight')).toMatchObject({ value: 60, session_id: 'mid' });
    expect(exerciseSeries(sessions, 'max_weight', null)).toEqual([{ at: 100, value: 50 }, { at: 200, value: 60 }, { at: 300, value: 60 }]);
    expect(exerciseSeries(sessions, 'max_weight', 150)).toHaveLength(2);
    // A run with only a time is still a workout that was done, just without a distance record.
    const [run] = groupExerciseSessions([row('x', 1, { duration_s: 1500 })], 'distance_duration');
    expect(run).toMatchObject({ session_id: 'x', bests: {}, sets: [{ duration_s: 1500 }] });
    expect(exerciseRecords([run!], 'distance_duration')).toEqual([]);
  });
});

describe('muscleWeeks', () => {
  it('counts sets per muscle and week, and cardio in minutes', () => {
    const at = (d: number) => new Date(2026, 11, d, 18).getTime();
    const weeks = muscleWeeks(
      [
        { start_time: at(21), muscle: 'chest', sets: 3, seconds: 0 }, // Monday of this week
        { start_time: at(20), muscle: 'chest', sets: 4, seconds: 0 }, // Sunday before
        { start_time: at(14), muscle: 'chest', sets: 2, seconds: 0 },
        { start_time: at(22), muscle: 'cardio', sets: 1, seconds: 1500 },
        { start_time: at(1), muscle: 'back', sets: 9, seconds: 0 },
      ],
      '2026-12-24',
      2,
    );
    expect(weeks.chest).toEqual([0, 6, 3]);
    expect(weeks.cardio).toEqual([0, 0, 25]);
    expect(weeks.back).toEqual([0, 0, 0]); // before the window
  });
});

describe('firstFullWeek', () => {
  it('starts the average at the first full week after the first workout', () => {
    const today = '2026-12-24'; // Thursday; the 4 full weeks start on 23 Nov, 30 Nov, 7 Dec and 14 Dec
    expect(firstFullWeek('2025-01-01', today, 4)).toBe(0); // trains for years, whatever happened lately
    expect(firstFullWeek('2026-11-23', today, 4)).toBe(0);
    expect(firstFullWeek('2026-11-25', today, 4)).toBe(1);
    expect(firstFullWeek('2026-12-14', today, 4)).toBe(3);
    expect(firstFullWeek('2026-12-16', today, 4)).toBe(4); // no full week yet
  });
});

describe('estimateMaintenance', () => {
  const today = '2026-12-24';
  const day = (n: number) => addDaysToKey(today, -n);
  const days = (count: number, kcal = 2400) => Array.from({ length: count }, (_, i) => ({ local_date: day(i + 1), kcal }));
  /** Weigh-ins every 3 days on a straight line. */
  const weighIns = (count: number, perWeek: number) =>
    Array.from({ length: count }, (_, i) => ({ local_date: day(28 - i * 3), value: 80 + (perWeek / 7) * i * 3 }));
  const ask = (p: Partial<Parameters<typeof estimateMaintenance>[0]>) =>
    estimateMaintenance({ days: days(28), weighIns: weighIns(9, -0.3), todayKey: today, formulaKcal: 2700, ...p });

  it('adds what the weight change was worth to what was eaten', () => {
    expect(ask({})).toEqual({ kcal: 2730, avgKcal: 2400, kgPerWeek: expect.closeTo(-0.3) });
    expect(ask({ weighIns: weighIns(9, 0.3) })).toMatchObject({ kcal: 2070 });
  });

  it('needs 21 full days and 8 weigh-ins over 3 weeks', () => {
    expect(ask({ days: days(20) })).toEqual({ missing: 'days' });
    expect(ask({ weighIns: weighIns(7, -0.3) })).toEqual({ missing: 'weighIns' });
    const bunched = Array.from({ length: 10 }, (_, i) => ({ local_date: day(i + 1), value: 80 }));
    expect(ask({ weighIns: bunched })).toEqual({ missing: 'weighIns' });
    // Eight weigh-ins, but on two days only.
    const twoDays = [...Array.from({ length: 7 }, () => ({ local_date: day(28), value: 80 })), { local_date: day(6), value: 81.2 }];
    expect(ask({ weighIns: twoDays })).toEqual({ missing: 'weighIns' });
    // A second weigh-in on a day doesn't pull the line towards that day.
    const w = weighIns(9, -0.3);
    expect(ask({ weighIns: [...w, w[0]!, w[0]!] })).toEqual(ask({ weighIns: w }));
  });

  it('leaves out half-logged days, today, and days outside the window', () => {
    const half = days(28).map((d, i) => (i < 5 ? { ...d, kcal: 1200 } : d)); // half of 2,400
    expect(ask({ days: half })).toMatchObject({ avgKcal: 2400 });
    expect(ask({ days: days(28).map((d, i) => (i < 8 ? { ...d, kcal: 700 } : d)) })).toEqual({ missing: 'days' });
    expect(ask({ days: [...days(28), { local_date: today, kcal: 9000 }, { local_date: day(29), kcal: 9000 }] })).toMatchObject({ avgKcal: 2400 });
  });

  it('hides a result that can’t be right', () => {
    expect(ask({ formulaKcal: 1900 })).toEqual({ missing: 'unlikely' }); // 2,730 is 44% above
    expect(ask({ formulaKcal: 4000 })).toEqual({ missing: 'unlikely' });
  });

  it('is used for the targets, but never under the minimum', () => {
    const profile = { birth_date: '1995-01-01', sex: 'male', height_cm: 180, activity: 'moderate' } as const;
    const goal = { kind: 'lose', rate_kg_per_week: 0.5 } as const;
    expect(calculateTargets(profile, goal, 80, today, 2730).kcal).toBe(2180);
    expect(calculateTargets(profile, goal, 80, today, 1800).kcal).toBe(MIN_KCAL.male);
    expect(calculateTargets(profile, goal, 80, today, null)).toEqual(calculateTargets(profile, goal, 80, today));
    expect(nutritionSettingsSchema.parse({ profile, goal })).toMatchObject({ maintenance_kcal: null, maintenance_dismissed_at: null });
  });
});
