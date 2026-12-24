import { createFood, findFoodByBarcode } from '../db/repositories/food';
import { userFoodHit, type LocalFoodHit } from '../db/repositories/builtinFoods';
import type { OffProduct } from './openFoodFacts';

/**
 * Turns an Open Food Facts product into a saved food for the ingredient picker: the food with that barcode if there
 * is one, else a new "My food" for a complete product. Null when values are missing (the user creates it by hand).
 */
export async function ensureFood(p: OffProduct): Promise<LocalFoodHit | null> {
  const mine = p.barcode ? await findFoodByBarcode(p.barcode) : null;
  if (mine) return userFoodHit({ ...mine, servings: JSON.stringify(mine.servings) });
  if (!p.complete || p.name.trim() === '') return null;
  const food = await createFood({
    name: p.name.slice(0, 120),
    brand: p.brand,
    barcode: p.barcode || null,
    source: 'open_food_facts',
    basis: p.basis,
    per100: p.per100,
    servings: p.serving ? [p.serving] : [],
  });
  return userFoodHit({ ...food, servings: JSON.stringify(food.servings) });
}
