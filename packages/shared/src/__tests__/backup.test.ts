import { describe, expect, it } from 'vitest';
import { backupsToDelete } from '../backup';

describe('backupsToDelete', () => {
  const day = (n: number) => {
    const d = new Date(Date.UTC(2026, 11, 24) - n * 86_400_000);
    return d.toISOString().slice(0, 10);
  };
  const file = (key: string, time = '1800') => `gymlog-backup-${key}_${time}.json`;

  it('keeps the last 14 days and the newest file of each month', () => {
    const names = Array.from({ length: 60 }, (_, n) => file(day(n))); // 24 Dec back to 26 Oct
    const kept = names.filter((n) => !backupsToDelete(names).includes(n));
    expect(kept).toEqual([...Array.from({ length: 14 }, (_, n) => file(day(n))), file('2026-11-30'), file('2026-10-31')]);
  });

  it('keeps only the newest file of a day', () => {
    const names = [file(day(0), '0900'), file(day(0), '1830'), file(day(1), '1200')];
    expect(backupsToDelete(names)).toEqual([file(day(0), '0900')]);
  });

  it('sorts names with and without seconds, and leaves files someone renamed alone', () => {
    const today = day(0);
    const mine = [`gymlog-backup-${today} before new phone.json`, `gymlog-backup-${today}-old-phone.json`];
    expect(backupsToDelete([file(today, '1830'), file(today, '183012'), file(today, '090000'), ...mine])).toEqual([file(today, '1830'), file(today, '090000')]);
  });

  it('stops after a year of months, and never touches other files', () => {
    const months = Array.from({ length: 20 }, (_, i) => file(`${2026 - Math.floor((i + 1) / 12)}-${String(12 - ((i + 0) % 12)).padStart(2, '0')}-01`));
    const names = [...new Set(months), 'holiday-photo.jpg', 'gymlog-backup-notes.txt', 'my gymlog-backup-2020-01-01_1200.json'];
    const gone = backupsToDelete(names, 1, 3);
    expect(names.filter((n) => n.startsWith('gymlog-backup-2') && !gone.includes(n))).toHaveLength(3);
    expect(gone.every((n) => n.startsWith('gymlog-backup-2'))).toBe(true);
    expect(backupsToDelete([])).toEqual([]);
  });
});
import { BACKUP_FORMAT, BACKUP_VERSION, buildFoodCsv, buildWeightCsv, buildWorkoutCsv, csvEscape, parseBackup, skippedDataMessage, type BackupTables } from '../backup';

const U = '11111111-1111-4111-8111-111111111111';
const S1 = '22222222-2222-4222-8222-222222222222';
const S2 = '22222222-2222-4222-8222-222222222223';
const SE1 = '33333333-3333-4333-8333-333333333331';
const SE2 = '33333333-3333-4333-8333-333333333332';
const EX_BENCH = '00000000-0000-4000-8000-000000000001';
const EX_ROW = '00000000-0000-4000-8000-000000000006';
const base = { created_at: 1, updated_at: 1, deleted_at: null };

const id = (n: number) => `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`;
const set = (n: number, seId: string, order: number, extra: Partial<BackupTables['sets'][number]> = {}) => ({
  ...base,
  id: id(n),
  user_id: U,
  session_exercise_id: seId,
  order_index: order,
  set_type: 'working' as const,
  weight_kg: 60,
  reps: 10,
  rpe: null,
  is_completed: true,
  completed_at: 5,
  duration_s: null,
  distance_m: null,
  notes: null,
  ...extra,
});

function tables(): BackupTables {
  return {
    users: [],
    workout_templates: [],
    foods: [],
    saved_meals: [],
    recipes: [],
    recipe_batches: [],
    food_log_entries: [],
    body_metrics: [],
    exercise_definitions: [
      { ...base, id: EX_BENCH, user_id: null, name: 'Bench Press (Barbell)', primary_muscle: 'chest', equipment: 'barbell', category: 'strength', archived_at: null, tracking_type: 'weight_reps' as const },
      { ...base, id: EX_ROW, user_id: null, name: 'Row, "heavy"', primary_muscle: 'back', equipment: 'barbell', category: 'strength', archived_at: null, tracking_type: 'weight_reps' as const },
    ],
    workout_sessions: [
      { ...base, id: S2, user_id: U, template_id: null, plan_day_id: null, title: 'Pull', start_time: 2_000_000, end_time: 2_000_000 + 30 * 60_000, notes: null, rpe: 8 },
      { ...base, id: S1, user_id: U, template_id: null, plan_day_id: null, title: null, start_time: 1_000_000, end_time: 1_000_000 + 45 * 60_000, notes: 'good, felt strong', rpe: null },
    ],
    session_exercises: [
      { ...base, id: SE1, user_id: U, session_id: S1, exercise_id: EX_BENCH, order_index: 0, notes: null, rest_seconds: null, superset_group: null },
      { ...base, id: SE2, user_id: U, session_id: S2, exercise_id: EX_ROW, order_index: 0, notes: null, rest_seconds: null, superset_group: null },
    ],
    sets: [
      set(2, SE1, 1, { reps: 8 }),
      set(1, SE1, 0, { set_type: 'warmup', weight_kg: 20 }),
      set(3, SE1, 2, { deleted_at: 9 }), // tombstone: excluded
      set(4, SE2, 0, { is_completed: false, weight_kg: null, reps: null }),
    ],
  };
}

describe('buildWorkoutCsv', () => {
  const lines = buildWorkoutCsv(tables()).trim().split('\r\n');

  it('writes a header and one row per live set, oldest workout first, in set order', () => {
    expect(lines[0]).toMatch(/^Date,Workout,Duration \(min\),Exercise,Set,/);
    expect(lines).toHaveLength(1 + 3);
    expect(lines[1]).toContain('Bench Press (Barbell),1,warmup,20,10');
    expect(lines[2]).toContain('Bench Press (Barbell),2,working,60,8');
    expect(lines[3]).toContain('Pull,30,');
  });

  it('escapes commas and quotes, and labels untitled workouts', () => {
    expect(lines[1]).toContain(',Workout,45,');
    expect(lines[1]).toContain('"good, felt strong"');
    expect(lines[3]).toContain('"Row, ""heavy"""');
    expect(lines[3]).toContain(',no,');
  });

  it('csvEscape handles empty values', () => {
    expect(csvEscape(null)).toBe('');
    expect(csvEscape('a\nb')).toBe('"a\nb"');
  });
});

const food = (n: number, extra: Partial<BackupTables['food_log_entries'][number]> = {}): BackupTables['food_log_entries'][number] => ({
  ...base,
  id: id(100 + n),
  user_id: U,
  local_date: '2026-12-01',
  meal: 'breakfast',
  logged_at: 1000 + n,
  kind: 'food',
  food_id: null,
  builtin_food_id: null,
  recipe_id: null,
  batch_id: null,
  name: 'Oats',
  serving_label: 'g',
  servings: 50,
  grams: 50,
  kcal: 190,
  protein_g: 6.5,
  carbs_g: 33,
  fat_g: null,
  fibre_g: 5,
  sugars_g: 0.5,
  sat_fat_g: 0.8,
  salt_g: 0,
  ...extra,
});

const weigh = (n: number, extra: Partial<BackupTables['body_metrics'][number]> = {}): BackupTables['body_metrics'][number] => ({
  ...base,
  id: id(200 + n),
  user_id: U,
  local_date: '2026-12-01',
  measured_at: 1000 + n,
  metric: 'weight',
  value: 80.5,
  ...extra,
});

describe('buildFoodCsv', () => {
  it('writes a header and one row per live entry', () => {
    const lines = buildFoodCsv({ food_log_entries: [food(1), food(2, { deleted_at: 9 })] }).trim().split('\r\n');
    expect(lines[0]).toBe('Date,Meal,Food,Amount,Unit,Grams,Calories,Protein (g),Carbs (g),Fat (g),Fibre (g),Sugars (g),Saturated fat (g),Salt (g)');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('2026-12-01,Breakfast,Oats,50,g,50,190,6.5,33,,5,0.5,0.8,0');
  });

  it('rounds amounts to two places', () => {
    const lines = buildFoodCsv({ food_log_entries: [food(1, { protein_g: 4.8839999999999995, grams: 299.70000000000005 })] }).split('\r\n');
    expect(lines[1]).toBe('2026-12-01,Breakfast,Oats,50,g,299.7,190,4.88,33,,5,0.5,0.8,0');
  });

  it('leaves unknown values empty, not 0, and quick adds have no amount', () => {
    const lines = buildFoodCsv({
      food_log_entries: [food(1, { kind: 'quick', name: 'Snack', serving_label: null, servings: null, grams: null, protein_g: null })],
    })
      .trim()
      .split('\r\n');
    expect(lines[1]).toBe('2026-12-01,Breakfast,Snack,,,,190,,33,,5,0.5,0.8,0');
  });

  it('sorts by date, then meal order, then logged time', () => {
    const lines = buildFoodCsv({
      food_log_entries: [
        food(1, { name: 'D2', local_date: '2026-12-02' }),
        food(2, { name: 'Snack', meal: 'snacks' }),
        food(3, { name: 'Dinner', meal: 'dinner' }),
        food(4, { name: 'Late', meal: 'breakfast', logged_at: 5000 }),
        food(5, { name: 'Early', meal: 'breakfast', logged_at: 10 }),
      ],
    })
      .trim()
      .split('\r\n')
      .slice(1)
      .map((l) => l.split(',')[2]);
    expect(lines).toEqual(['Early', 'Late', 'Dinner', 'Snack', 'D2']);
  });

  it('turns a formula in a food name into text', () => {
    const lines = buildFoodCsv({ food_log_entries: [food(1, { name: '=HYPERLINK("http://x","go")' })] }).trim().split('\r\n');
    expect(lines[1]).toContain(`"'=HYPERLINK(""http://x"",""go"")"`);
  });
});

describe('buildWeightCsv', () => {
  it('writes a header and one row per live weigh-in, oldest first', () => {
    const lines = buildWeightCsv({
      body_metrics: [weigh(2, { local_date: '2026-12-02', value: 81 }), weigh(1), weigh(3, { deleted_at: 9 })],
    })
      .trim()
      .split('\r\n');
    expect(lines).toEqual(['Date,Weight (kg)', '2026-12-01,80.5', '2026-12-02,81']);
  });
});

describe('csvEscape formula guard', () => {
  it('prefixes text that a spreadsheet would run', () => {
    expect(csvEscape('=1+1')).toBe("'=1+1");
    expect(csvEscape('+1')).toBe("'+1");
    expect(csvEscape('-1')).toBe("'-1");
    expect(csvEscape('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvEscape('\tx')).toBe("'\tx");
    expect(csvEscape('\rx')).toBe(`"'\rx"`);
  });

  it('leaves numbers alone, also negative ones', () => {
    expect(csvEscape(-20)).toBe('-20');
    expect(csvEscape(0)).toBe('0');
  });

  it('is applied in the workout export too', () => {
    const t = tables();
    t.sets[0] = { ...t.sets[0]!, notes: '=cmd' };
    expect(buildWorkoutCsv(t)).toContain(",'=cmd");
  });
});

describe('parseBackup', () => {
  const valid = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: 123,
    app_version: '0.1.0',
    user_id: U,
    tables: tables(),
  };

  it('accepts a valid backup and fills defaults', () => {
    const r = parseBackup(JSON.stringify(valid));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.backup.tables.sets).toHaveLength(4);
      expect(r.backup.telemetry_points).toEqual([]);
    }
  });

  it('rejects non-JSON, foreign files, newer versions and damaged rows with friendly errors', () => {
    expect(parseBackup('nope')).toMatchObject({ ok: false, error: expect.stringContaining('not valid JSON') });
    expect(parseBackup('{"format":"other","version":1}')).toMatchObject({ ok: false, error: expect.stringContaining('isn’t a Gym Log backup') });
    expect(parseBackup(JSON.stringify({ ...valid, version: BACKUP_VERSION + 1 }))).toMatchObject({
      ok: false,
      error: expect.stringContaining('newer version'),
    });
    const damaged = { ...valid, tables: { ...valid.tables, sets: [{ ...valid.tables.sets[0], reps: 'ten' }] } };
    expect(parseBackup(JSON.stringify(damaged))).toMatchObject({ ok: false, error: expect.stringContaining('damaged') });
  });

  it('reports tables it does not know and still parses the rest', () => {
    const file = { ...valid, tables: { ...valid.tables, meal_plans: [{ id: 'x' }] } };
    const r = parseBackup(JSON.stringify(file));
    expect(r.ok && r.skippedTables).toEqual(['meal_plans']);
    expect(r.ok && r.backup.tables.sets).toHaveLength(4);
    expect(skippedDataMessage(['meal_plans'])).toBe(
      'Some data (meal_plans) was skipped because this backup is from a newer app version. Update the app to restore it.',
    );
    expect(skippedDataMessage([])).toBeNull();
  });

  it('parses an old backup that has no food tables', () => {
    const old = JSON.parse(JSON.stringify(valid));
    for (const t of ['foods', 'saved_meals', 'recipes', 'recipe_batches', 'food_log_entries', 'body_metrics']) delete old.tables[t];
    const r = parseBackup(JSON.stringify(old));
    expect(r.ok && r.backup.tables.food_log_entries).toEqual([]);
    expect(r.ok && r.skippedTables).toEqual([]);
  });
});
