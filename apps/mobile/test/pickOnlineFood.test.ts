import { beforeEach, describe, expect, it } from 'vitest';
import { createFood, findFoodByBarcode } from '../src/db/repositories/food';
import { db } from '../src/db/client';
import { ensureFood } from '../src/services/pickOnlineFood';
import type { OffProduct } from '../src/services/openFoodFacts';
import { freshApp } from './helpers';

const zero = { kcal: 0, protein_g: null, carbs_g: null, fat_g: null, fibre_g: null, sugars_g: null, sat_fat_g: null, salt_g: null };
const product = (over: Partial<OffProduct> = {}): OffProduct => ({
  barcode: '5000000000017',
  name: 'Oat bar',
  brand: 'Acme',
  basis: 'g',
  per100: { ...zero, kcal: 400, protein_g: 8 },
  serving: { label: '1 bar', grams: 40 },
  kcalKnown: true,
  complete: true,
  ...over,
});
const countFoods = async () => (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM foods WHERE deleted_at IS NULL'))!.n;

beforeEach(async () => {
  await freshApp();
});

describe('ensureFood', () => {
  it('returns the saved food for a known barcode and makes no second one', async () => {
    await createFood({ name: 'Mine', brand: null, barcode: '5000000000017', source: 'custom', basis: 'g', per100: { ...zero, kcal: 100, protein_g: 1 }, servings: [] });
    const hit = await ensureFood(product());
    expect(hit?.name).toBe('Mine');
    expect(hit?.ref.kind).toBe('food');
    expect(await countFoods()).toBe(1);
  });

  it('saves a complete product once', async () => {
    const first = await ensureFood(product());
    const second = await ensureFood(product());
    expect(first?.name).toBe('Oat bar');
    expect(first?.servings).toEqual([{ label: '1 bar', grams: 40 }]);
    expect(second?.ref).toEqual(first?.ref);
    expect(await countFoods()).toBe(1);
    expect((await findFoodByBarcode('5000000000017'))?.source).toBe('open_food_facts');
  });

  it('does not save an incomplete product', async () => {
    expect(await ensureFood(product({ complete: false, barcode: '5000000000024' }))).toBeNull();
    expect(await countFoods()).toBe(0);
  });
});
