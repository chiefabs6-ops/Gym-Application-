/**
 * Speed with years of data: 600 workouts, 12,000 sets, 300 own foods. Run with `npx vitest bench --run` from
 * apps/mobile (not part of `npm test`). Numbers are for this PC; a phone is several times slower.
 */
import { bench, describe } from 'vitest';
import { DEFAULT_EXERCISES } from '@gym/shared';
import { db } from '../src/db/client';
import { PREVIOUS_SETS_SQL, previousSetsParams } from '../src/db/matchPrevious';
import { searchLocalFoods } from '../src/db/repositories/builtinFoods';
import { HISTORY_PAGE_SQL, HISTORY_SINCE_SQL, HISTORY_SQL } from '../src/db/repositories/stats';
import { getSessionPRCount, getSessionPRCounts } from '../src/services/prEngine';
import { freshApp } from './helpers';

const DAY = 86_400_000;
const NOW = new Date('2026-12-24T12:00:00').getTime();
const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-9000-${String(n).padStart(12, '0')}`;

async function seedYears() {
  const userId = await freshApp();
  const lifts = DEFAULT_EXERCISES.filter((e) => e.tracking_type === 'weight_reps').slice(0, 20);
  await db.withTransactionAsync(async () => {
    let se = 0;
    let s = 0;
    for (let w = 0; w < 600; w++) {
      const start = NOW - (600 - w) * 2 * DAY;
      await db.runAsync(
        `INSERT INTO workout_sessions (id, user_id, title, start_time, end_time, created_at, updated_at) VALUES (?, ?, 'Push', ?, ?, ?, ?)`,
        [id(1, w), userId, start, start + 3_600_000, start, start],
      );
      for (let e = 0; e < 5; e++) {
        const seId = id(2, se++);
        await db.runAsync(
          `INSERT INTO session_exercises (id, user_id, session_id, exercise_id, order_index, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [seId, userId, id(1, w), lifts[(w * 5 + e) % lifts.length]!.id, e, start, start],
        );
        for (let k = 0; k < 4; k++) {
          await db.runAsync(
            `INSERT INTO sets (id, user_id, session_exercise_id, order_index, set_type, weight_kg, reps, is_completed, completed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'working', ?, ?, 1, ?, ?, ?)`,
            [id(3, s++), userId, seId, k, 40 + (w % 60), 5 + (k % 4), start + (e * 4 + k) * 120_000, start, start],
          );
        }
      }
    }
    for (let f = 0; f < 300; f++) {
      await db.runAsync(
        `INSERT INTO foods (id, user_id, name, brand, source, basis, kcal, servings, created_at, updated_at) VALUES (?, ?, ?, 'Łaciate', 'custom', 'g', 100, '[]', 0, 0)`,
        [id(4, f), userId, `Śmietana number ${f}`],
      );
    }
  });
}
await seedYears();
const page = (await db.getAllAsync<{ id: string }>(HISTORY_PAGE_SQL, [50, 0])).map((r) => r.id);

describe('History: PR badges for one page of 50', () => {
  bench('one query per workout (before)', async () => void (await Promise.all(page.map(getSessionPRCount))));
  bench('one query for the page', async () => void (await getSessionPRCounts(page)));
});

describe('Stats: weekly totals', () => {
  bench('every workout (before)', async () => void (await db.getAllAsync(HISTORY_SQL)));
  bench('only the weeks shown', async () => void (await db.getAllAsync(HISTORY_SINCE_SQL, [NOW - 63 * DAY])));
});

const LIFT = DEFAULT_EXERCISES.find((e) => e.tracking_type === 'weight_reps')!.id;

describe('Workout: last time of a lift done 150 times', () => {
  const last = (occurrence: number | null, before: number | null = null) =>
    db.getAllAsync(PREVIOUS_SETS_SQL, previousSetsParams({ exerciseId: LIFT, excludeSessionId: '', occurrence, before }));
  bench('newest', async () => void (await last(null)));
  bench('second place, never done', async () => void (await last(1)));
});

describe('Food search', () => {
  bench('300 own foods', async () => void (await searchLocalFoods('smietana')));
});
