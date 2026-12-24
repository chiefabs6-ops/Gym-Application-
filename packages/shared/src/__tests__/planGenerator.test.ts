import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EXERCISES } from '../exercises';
import {
  SLOTS,
  SPLITS,
  alternatives,
  estimatedMinutes,
  generatePlan,
  swapExercise,
  validDays,
  weeklySets,
  type GeneratorInput,
} from '../planGenerator';
import {
  GENERATED_NOTICE,
  SAFETY_CHECK,
  SAFETY_TIPS,
  firstGeneratorStep,
  isGeneratedRoutine,
  isKnownMinor,
  needsSafetyCheck,
  nextGeneratorStep,
  type GeneratorEvent,
  type GeneratorStep,
} from '../planSafety';

const byId = new Map(DEFAULT_EXERCISES.map((e) => [e.id, e]));

/** Every combination of answers the questions page allows. */
const ALL: GeneratorInput[] = SPLITS.flatMap((split) =>
  validDays(split).flatMap((days) =>
    (['new', 'some'] as const).flatMap((level) =>
      (['general', 'muscle', 'strength'] as const).flatMap((goal) =>
        (['gym', 'dumbbells', 'none'] as const).flatMap((equipment) =>
          ([30, 45, 60] as const).map((minutes) => ({ split, days, level, goal, equipment, minutes })),
        ),
      ),
    ),
  ),
);
const label = (i: GeneratorInput) => Object.values(i).join(' ');
/** What each kind of exercise needs, by its `equipment`. */
const FITS: Record<GeneratorInput['equipment'], (e: { equipment: string; name: string }) => boolean> = {
  gym: () => true,
  // No bar to hang from and no dip bars at home.
  dumbbells: (e) => e.equipment === 'dumbbell' || (e.equipment === 'bodyweight' && !/pull up|chin up|dip|hanging|back extension/i.test(e.name)),
  none: (e) => e.equipment === 'band' || (e.equipment === 'bodyweight' && !/pull up|chin up|dip|hanging|back extension/i.test(e.name)),
};

describe('generatePlan, for every combination of answers', () => {
  it('covers them all', () => expect(ALL).toHaveLength(5 * 2 * 3 * 3 * 3));

  // Problems are collected and checked once: thousands of expect() calls make these tests slow.
  it('gives legs, push and pull 4 to 20 sets a week', () => {
    const wrong = ALL.flatMap((input) =>
      Object.entries(weeklySets(generatePlan(input), input))
        .filter(([, sets]) => sets < 4 || sets > 20)
        .map(([group, sets]) => `${label(input)}: ${group} ${sets}`),
    );
    expect(wrong).toEqual([]);
  });

  it('uses real exercises that fit the equipment, never twice in a day, with sensible numbers', () => {
    const wrong: string[] = [];
    for (const input of ALL) {
      for (const day of generatePlan(input).days) {
        const check = (ok: boolean, what: string) => ok || wrong.push(`${label(input)}, ${day.name}: ${what}`);
        check(day.exercises.length > 0, 'empty');
        check(new Set(day.exercises.map((e) => e.exercise_id)).size === day.exercises.length, 'an exercise twice');
        for (const e of day.exercises) {
          const def = byId.get(e.exercise_id);
          if (!def) {
            check(false, `unknown ${e.exercise_id}`);
            continue;
          }
          check(FITS[input.equipment](def), `${def.name} doesn't fit the equipment`);
          check(e.sets >= 2 && e.sets <= 5, `${def.name}: ${e.sets} sets`);
          check(e.why !== '', `${def.name}: no reason`);
          const timed = e.duration_s === 30 && e.rep_min === 0 && e.rep_max === 0;
          const reps = e.duration_s === null && e.rep_min >= 6 && e.rep_max <= 15 && e.rep_min < e.rep_max;
          check(def.tracking_type === 'duration' ? timed : reps, `${def.name}: ${e.rep_min}–${e.rep_max}, ${e.duration_s} s`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('fits the time, or only the lifts that always stay are left', () => {
    const extras = ['single_leg', 'leg_curl', 'shoulders', 'biceps', 'triceps', 'calves', 'core'];
    for (const input of ALL) {
      const plan = generatePlan(input);
      for (const day of plan.days) {
        expect(day.minutes, label(input)).toBe(estimatedMinutes(day.exercises));
        if (day.minutes > input.minutes) {
          const extra = day.exercises.filter((e) => extras.includes(e.slot) || (day.name === 'Full body A' && e.slot === 'hinge'));
          expect(extra, label(input)).toEqual([]);
          expect(plan.notes.join(' ')).toContain(`longer than ${input.minutes} minutes`);
        }
      }
    }
  });

  it('gives the same plan for the same answers', () => {
    for (const input of ALL) expect(generatePlan({ ...input })).toEqual(generatePlan(input));
  });

  it('has a squat or leg press, a push and a pull in every plan', () => {
    for (const input of ALL) {
      const slots = generatePlan(input).days.flatMap((d) => d.exercises.map((e) => e.slot));
      expect(slots, label(input)).toEqual(expect.arrayContaining(['squat', 'push_flat', 'pull_row']));
    }
  });
});

describe('generatePlan', () => {
  const base: GeneratorInput = { split: 'full_body', days: 2, level: 'new', goal: 'general', equipment: 'gym', minutes: 45 };
  const names = (list: { exercise_id: string }[]) => list.map((e) => byId.get(e.exercise_id)!.name);

  it('starts a new lifter on machines, biggest lifts first', () => {
    const [a, b] = generatePlan(base).days;
    expect(names(a!.exercises).slice(0, 3)).toEqual(['Leg Press (Machine)', 'Chest Press (Machine)', 'Seated Row (Cable)']);
    expect(names(b!.exercises).slice(0, 3)).toEqual(['Romanian Deadlift (Dumbbell)', 'Shoulder Press (Machine)', 'Lat Pulldown (Cable)']);
    expect(a!.exercises[0]).toMatchObject({ sets: 3, rep_min: 8, rep_max: 12, rest_seconds: 120 });
  });

  it('gives new lifters 2 sets from 3 days on, and strength 6–8 reps only where there is a weight', () => {
    expect(generatePlan({ ...base, days: 3 }).days[0]!.exercises[0]!.sets).toBe(2);
    expect(generatePlan({ ...base, level: 'some', days: 3 }).days[0]!.exercises[0]!.sets).toBe(3);
    expect(generatePlan({ ...base, goal: 'strength' }).days[0]!.exercises[0]).toMatchObject({ rep_min: 6, rep_max: 8 });
    expect(generatePlan({ ...base, goal: 'strength', equipment: 'none' }).days[0]!.exercises[0]).toMatchObject({ rep_min: 8, rep_max: 12 });
  });

  it('adds sets when only one push is left, and says the days are short', () => {
    const plan = generatePlan({ ...base, split: 'push_pull_legs', days: 3, equipment: 'none' });
    expect(plan.days[0]!.exercises).toHaveLength(1);
    expect(plan.days[0]!.exercises[0]).toMatchObject({ sets: 4 });
    expect(plan.notes.join(' ')).toContain('Some days are short');
    expect(plan.notes.join(' ')).toContain('Each muscle is trained once a week');
  });

  it('falls back to the lowest number of days when it doesn’t go with the split', () => {
    expect(generatePlan({ ...base, days: 6 }).name).toBe('Full body, 2 days a week');
  });

  it('offers swaps that fit, with reps or time to match', () => {
    for (const equipment of ['gym', 'dumbbells', 'none'] as const) {
      for (const slot of SLOTS) {
        for (const id of alternatives(slot, equipment)) expect(FITS[equipment](byId.get(id)!), `${equipment} ${slot} ${id}`).toBe(true);
      }
    }
    const plan = generatePlan({ ...base, minutes: 60 });
    const core = plan.days[0]!.exercises.find((e) => e.slot === 'core')!;
    expect(core.duration_s).toBe(30);
    const crunch = DEFAULT_EXERCISES.find((e) => e.name === 'Cable Crunch (Cable)')!.id;
    expect(alternatives('core', 'gym')).toContain(crunch);
    expect(swapExercise(core, crunch, 'general')).toMatchObject({ exercise_id: crunch, sets: core.sets, rep_min: 10, rep_max: 15, duration_s: null });
  });
});

describe('plan safety', () => {
  const DAY = 86_400_000;
  it('asks the check once, and again after 12 months or with a wrong clock', () => {
    const now = Date.UTC(2026, 11, 24);
    expect(needsSafetyCheck(null, now)).toBe(true);
    expect(needsSafetyCheck(now - 364 * DAY, now)).toBe(false);
    expect(needsSafetyCheck(now - 366 * DAY, now)).toBe(true);
    expect(needsSafetyCheck(now + DAY, now)).toBe(true);
  });

  it('can’t reach a plan without passing the check', () => {
    const now = Date.UTC(2026, 11, 24);
    expect(firstGeneratorStep({ okAt: null, now, minor: false })).toBe('safety');
    expect(firstGeneratorStep({ okAt: now, now, minor: false })).toBe('questions');
    expect(firstGeneratorStep({ okAt: now, now, minor: true })).toBe('adults');

    // Every way through the pages: whoever gets to the questions has passed on the way there.
    const events: GeneratorEvent[] = ['none_apply', 'one_applies', 'gp_ok', 'under_18', 'generate', 'back'];
    const seen = new Set<string>();
    const walk = (step: GeneratorStep, passed: boolean) => {
      if (seen.has(`${step} ${passed}`)) return;
      seen.add(`${step} ${passed}`);
      for (const event of events) {
        const next = nextGeneratorStep(step, event);
        if (next.passed) expect([`${step} ${event}`]).toEqual([expect.stringMatching(/^(safety none_apply|gp gp_ok)$/)]);
        walk(next.step, passed || next.passed);
      }
    };
    walk('safety', false);
    expect(seen.has('questions false')).toBe(false);
    expect(seen.has('review false')).toBe(false);
    expect(seen.has('review true')).toBe(true);
    expect(nextGeneratorStep('safety', 'one_applies')).toEqual({ step: 'gp', passed: false });
    expect(nextGeneratorStep('gp', 'generate')).toEqual({ step: 'gp', passed: false });

    // Under 18: only a way out.
    const minor = events.map((e) => nextGeneratorStep('adults', e));
    expect(minor.every((m) => !m.passed && (m.step === 'adults' || m.step === 'leave'))).toBe(true);
  });

  it('knows a minor only from a birth date', () => {
    expect(isKnownMinor('2010-01-01', '2026-12-24')).toBe(true);
    expect(isKnownMinor('2008-12-24', '2026-12-24')).toBe(false);
    expect(isKnownMinor(null, '2026-12-24')).toBe(false);
  });

  it('keeps the agreed wording, word for word as in the spec', () => {
    const plain = (s: string) => s.replace(/[’‘]/g, "'").replace(/\*\*/g, '').replace(/\n> ?/g, ' ').replace(/\s+/g, ' ');
    const spec = plain(readFileSync(new URL('../../../../docs/superpowers/specs/2026-12-24-plan-generator-design.md', import.meta.url), 'utf8').replace(/\r/g, ''));
    const texts = [...Object.values(SAFETY_CHECK).flat(), GENERATED_NOTICE, ...SAFETY_TIPS.map((t) => t.text)];
    expect(texts.filter((t) => !spec.includes(plain(t).replace(/\.$/, '')))).toEqual([]);
    expect(SAFETY_CHECK.points).toHaveLength(6);
    expect(SAFETY_TIPS).toHaveLength(8);
    expect(SAFETY_TIPS.filter((t) => t.urgent)).toHaveLength(1);
    expect(isGeneratedRoutine(GENERATED_NOTICE)).toBe(true);
    expect(isGeneratedRoutine('my own notes')).toBe(false);
    expect(isGeneratedRoutine(null)).toBe(false);
  });
});
