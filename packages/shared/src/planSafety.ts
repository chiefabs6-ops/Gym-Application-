import { ageOn } from './targets';

/**
 * Safety texts of the plan generator. The wording is agreed (docs/superpowers/specs/2026-12-24-plan-generator-design.md
 * §5): change it there first, never only here.
 */
export const SAFETY_CHECK = {
  title: 'Before you start',
  intro: 'This plan is made for healthy adults. Talk to your GP first if any of these is true:',
  points: [
    'You are under 18',
    'You have a heart condition, high blood pressure, diabetes, arthritis or another long-term condition',
    'You get chest pain or pressure, dizziness, fainting or unusual breathlessness',
    'You have an injury, or joint pain, or you had an operation recently',
    'You are pregnant or had a baby recently',
    'You have not exercised for a long time, or you are not sure exercise is safe for you',
  ],
  none: 'None of these apply',
  some: 'One of these applies',
  gpFirst: 'Please talk to your GP or a physiotherapist before using a generated plan.',
  gpOk: 'My GP says it’s fine',
  under18: 'I’m under 18',
  adultsOnly: 'The plan generator is for adults.',
} as const;

/** On the review page and in each generated routine's notes. */
export const GENERATED_NOTICE =
  'The app generated this plan from general training advice. It doesn’t know your health, your technique or your gym, so ' +
  'parts of it may not suit you. Change anything you like. If you are new to lifting, ask a qualified trainer to check your form.';

/** Before the first generated workout, and under "Safety" in the plan. `urgent` lines are shown in bold. */
export const SAFETY_TIPS: readonly { text: string; urgent?: boolean }[] = [
  { text: 'Warm up for about 5 minutes, then do a light set first.' },
  { text: 'Start lighter than you think. Good form comes first.' },
  { text: 'Breathe out as you lift, in as you lower. Don’t hold your breath.' },
  { text: 'Stop with 2–3 good reps left. Use a spotter or safety bars for heavy barbell lifts.' },
  { text: 'Leave a day between workouts. Don’t train when you are ill.' },
  { text: 'Sore muscles for up to 3 days are normal. Sharp pain is not: stop that exercise.' },
  {
    text: 'Stop and call 112 or 999 straight away for chest pain or pressure, pain spreading to your arm, neck or jaw, fainting, or bad breathlessness.',
    urgent: true,
  },
  { text: 'If pain or dizziness doesn’t go away after you stop, talk to your GP.' },
];

/** The check is asked again after 12 months. */
const SAFETY_VALID_MS = 365 * 24 * 60 * 60 * 1000;

/** True when the safety check has to be passed (again). A date in the future (wrong clock) doesn't count. */
export const needsSafetyCheck = (okAt: number | null, now: number): boolean =>
  okAt === null || okAt > now || now - okAt > SAFETY_VALID_MS;

/** Pages of the generator. `leave` = back to where the user came from. */
export type GeneratorStep = 'safety' | 'gp' | 'adults' | 'questions' | 'review' | 'leave';
export type GeneratorEvent = 'none_apply' | 'one_applies' | 'gp_ok' | 'under_18' | 'generate' | 'back';

/** Where the generator opens: never at the questions without a valid check, and never for a known minor. */
export function firstGeneratorStep(p: { okAt: number | null; now: number; minor: boolean }): GeneratorStep {
  if (p.minor) return 'adults';
  return needsSafetyCheck(p.okAt, p.now) ? 'safety' : 'questions';
}

/**
 * The next page. The questions are only reached through "None of these apply" or "My GP says it's fine" (`passed`: save
 * today's date, and nothing else). An event that a page doesn't have changes nothing.
 */
export function nextGeneratorStep(step: GeneratorStep, event: GeneratorEvent): { step: GeneratorStep; passed: boolean } {
  const to = (next: GeneratorStep, passed = false) => ({ step: next, passed });
  if (step === 'safety') {
    if (event === 'none_apply') return to('questions', true);
    if (event === 'one_applies') return to('gp');
    if (event === 'back') return to('leave');
  }
  if (step === 'gp') {
    if (event === 'gp_ok') return to('questions', true);
    if (event === 'under_18') return to('adults');
    if (event === 'back') return to('safety');
  }
  if (step === 'adults' && event === 'back') return to('leave');
  if (step === 'questions') {
    if (event === 'generate') return to('review');
    if (event === 'back') return to('leave');
  }
  if (step === 'review' && event === 'back') return to('questions');
  return to(step);
}

/** Known to be under 18 from the body details. No birth date = not known. */
export const isKnownMinor = (birthDate: string | null | undefined, todayKey: string): boolean =>
  !!birthDate && ageOn(birthDate, todayKey) < 18;

/** True for a routine the generator made (its notes start with the notice). */
export const isGeneratedRoutine = (notes: string | null | undefined): boolean => !!notes?.startsWith(GENERATED_NOTICE);
