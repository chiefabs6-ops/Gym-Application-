import { FoodSearchRow } from './FoodSearchRow';

/** Shown in an empty meal when the day before has food in it: one tap copies it. */
export function SameAsYesterdayRow({ names, kcal, onCopy }: { names: string; kcal: number; onCopy: () => void }) {
  return <FoodSearchRow title="Same as yesterday" detail={`${Math.round(kcal)} kcal · ${names}`} onPress={onCopy} onAdd={onCopy} />;
}
