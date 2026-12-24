import type { PackColour, Tier } from './theme';

export interface CardInfo {
  /** Same file names as card-studio, so your own pictures land on the right card. */
  file: string;
  /** Card number: it decides the engraving. */
  no: number;
  name: string;
  tier: Tier;
  plan: string;
}
export interface PackInfo {
  name: string;
  title: string;
  colour: PackColour;
  mins: string;
  /** On the wrapper: the name in Japanese, and what it trains. */
  kana: string;
  muscles: string;
  cards: CardInfo[];
}

const c = (file: string, no: number, name: string, tier: Tier, plan: string): CardInfo => ({ file, no, name, tier, plan });

/** Sample workouts, the same as in the mockup. */
export const PACKS: PackInfo[] = [
  {
    name: 'Push A', title: 'Push', colour: 'red', kana: 'プッシュ', muscles: 'Chest, shoulders, triceps', mins: 'about 65 min',
    cards: [
      c('bench-press-barbell', 1, 'Bench Press', 'gold', '5 sets, 85 kg'),
      c('incline-bench-press-dumbbell', 2, 'Incline Bench Press', 'silver', '3 sets, 30 kg'),
      c('shoulder-press-dumbbell', 33, 'Shoulder Press', 'silver', '3 sets, 25 kg'),
      c('lateral-raise-dumbbell', 10, 'Lateral Raise', 'bronze', '3 sets, 10 kg'),
      c('triceps-pushdown-rope', 30, 'Triceps Pushdown', 'silver', '3 sets, 27.5 kg'),
    ],
  },
  {
    name: 'Pull A', title: 'Pull', colour: 'blue', kana: 'プル', muscles: 'Back and biceps', mins: 'about 65 min',
    cards: [
      c('deadlift-barbell', 5, 'Deadlift', 'gold', '3 sets, 140 kg'),
      c('lat-pulldown-cable', 7, 'Lat Pulldown', 'silver', '3 sets, 65 kg'),
      c('seated-row-cable', 28, 'Seated Row', 'silver', '3 sets, 60 kg'),
      c('rear-delt-fly-dumbbell', 32, 'Rear Delt Fly', 'silver', '3 sets, 10 kg'),
      c('bicep-curl-dumbbell', 11, 'Bicep Curl', 'gold', '3 sets, 14 kg'),
    ],
  },
  {
    name: 'Leg day', title: 'Legs', colour: 'amber', kana: '脚トレ', muscles: 'Quads, hams, calves', mins: 'about 70 min',
    cards: [
      c('squat-barbell', 15, 'Squat', 'gold', '4 sets, 110 kg'),
      c('romanian-deadlift-barbell', 18, 'Romanian Deadlift', 'silver', '3 sets, 90 kg'),
      c('leg-press-machine', 16, 'Leg Press', 'silver', '3 sets, 180 kg'),
      c('lying-leg-curl-machine', 19, 'Lying Leg Curl', 'silver', '3 sets, 45 kg'),
      c('standing-calf-raise-machine', 21, 'Standing Calf Raise', 'bronze', '4 sets, 80 kg'),
    ],
  },
  {
    name: 'Cardio & core', title: 'Cardio', colour: 'green', kana: '有酸素', muscles: 'Heart, lungs, core', mins: 'about 45 min',
    cards: [
      c('running', 24, 'Running', 'gold', '5 km'),
      c('plank', 22, 'Plank', 'gold', '3 sets, 1 min'),
      c('hanging-leg-raise', 23, 'Hanging Leg Raise', 'silver', '3 sets, 12 reps'),
    ],
  },
];

/** The same pack with another number of cards, to try short and long workouts. */
export function withCount(pack: PackInfo, count: number | null): PackInfo {
  if (count === null) return pack;
  const all = PACKS.flatMap((p) => p.cards);
  const own = pack.cards, rest = all.filter((x) => !own.includes(x));
  return { ...pack, cards: [...own, ...rest].slice(0, count) };
}
