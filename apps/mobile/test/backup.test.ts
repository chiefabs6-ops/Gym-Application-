import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYNC_TABLES, parseBackup } from '@gym/shared';
import { Directory, File, resetFileSystem } from './mocks/expoFileSystem';
import { shared } from './mocks/expoSharing';
import { db } from '../src/db/client';
import { getMeta, setMeta } from '../src/db/meta';
import { getLocalUser } from '../src/db/repositories/user';
import { buildBackup, chooseAutoBackupFolder, hasUnsavedChanges, needsBackupReminder, pickBackupFile, restoreBackup, runAutoBackup, shareFoodCsv, shareWeightCsv, shareWorkoutsCsv, summarize } from '../src/services/backup';
import { quickAdd } from '../src/db/repositories/food';
import { logWeight } from '../src/db/repositories/body';
import { createRecord } from '../src/db/mutate';
import { useSettingsStore } from '../src/state/settingsStore';
import { BENCH, SQUAT, freshApp, logWorkout, rows } from './helpers';

const FOLDER = 'content://test/tree/primary%3ADocuments';

async function snapshot() {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const t of SYNC_TABLES) if (t !== 'users') out[t] = await rows(t);
  return out;
}

beforeEach(async () => {
  resetFileSystem();
  await freshApp();
});

describe('backup → wipe → restore', () => {
  it('restores identical data on a fresh install (re-owned by the new device user)', async () => {
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }, { weight: 65, reps: 8, type: 'drop' }]);
    await logWorkout(SQUAT, [{ weight: 100, reps: 5 }], { finish: false });
    const oldUser = (await getLocalUser())!.id;
    const before = await snapshot();

    const parsed = parseBackup(JSON.stringify(await buildBackup()));
    expect(parsed.ok).toBe(true);

    const newUser = await freshApp(); // "uninstall + reinstall"
    const stats = await restoreBackup(parsed.ok ? parsed.backup : (null as never));
    expect(stats.added).toBeGreaterThan(0);

    const after = await snapshot();
    const reowned = JSON.parse(JSON.stringify(before).replaceAll(oldUser, newUser));
    expect(after).toEqual(reowned);
  });

  it('restores food, food log entries and weigh-ins, re-owned by the new user, and counts them', async () => {
    const userId = (await getLocalUser())!.id;
    const food = await createRecord('foods', { user_id: userId, name: 'Oats', brand: null, barcode: '5000000000001', source: 'custom', basis: 'g',
      kcal: 375, protein_g: 11, carbs_g: 60, fat_g: 8, fibre_g: null, sugars_g: null, sat_fat_g: null, salt_g: null, servings: [{ label: '1 bowl', grams: 60 }], archived_at: null });
    await createRecord('food_log_entries', { user_id: userId, local_date: '2026-10-26', meal: 'breakfast', logged_at: 1, kind: 'food',
      food_id: food.id, builtin_food_id: null, recipe_id: null, batch_id: null, name: 'Oats', serving_label: '1 bowl', servings: 1, grams: 60,
      kcal: 225, protein_g: 6.6, carbs_g: 36, fat_g: 4.8, fibre_g: null, sugars_g: null, sat_fat_g: null, salt_g: null });
    await createRecord('body_metrics', { user_id: userId, local_date: '2026-10-26', measured_at: 1, metric: 'weight', value: 80.4 });
    const before = await snapshot();
    const backup = await buildBackup();
    expect(summarize(backup)).toMatchObject({ foodEntries: 1, foods: 1, weighIns: 1 });

    const newUser = await freshApp();
    await restoreBackup(backup);
    expect(await snapshot()).toEqual(JSON.parse(JSON.stringify(before).replaceAll(userId, newUser)));
  });

  it('restoring the same backup twice changes nothing the second time', async () => {
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    const backup = await buildBackup();
    await freshApp();
    await restoreBackup(backup);
    const second = await restoreBackup(backup);
    expect(second).toMatchObject({ added: 0, updated: 0 });
  });

  it('keeps newer local edits instead of older backup values (merge, not overwrite)', async () => {
    const { setIds } = await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    const backup = await buildBackup();
    const { updateSet } = await import('../src/db/repositories/workouts');
    await updateSet(setIds[0]!, { weight_kg: 70 }); // edited after the backup
    await restoreBackup(backup);
    const set = (await rows('sets')).find((r) => r.id === setIds[0]);
    expect(set!.weight_kg).toBe(70);
  });

  it('brings settings back on a fresh install', async () => {
    await useSettingsStore.getState().update({ unit: 'imperial', default_rest_seconds: 135, rest_presets: [75] });
    const backup = await buildBackup();
    await freshApp();
    await restoreBackup(backup);
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState()).toMatchObject({ unit: 'imperial', default_rest_seconds: 135, rest_presets: [75] });
  });
});

describe('restoring after the first-launch pages', () => {
  /** A backup from a metric phone with a training plan and a rest preset. */
  const planBackup = async () => {
    await useSettingsStore.getState().update({
      unit: 'metric',
      training_plan: { preset: null, days: [{ id: 'push', name: 'Push' }, { id: 'pull', name: 'Pull' }] },
      rest_presets: [75],
    });
    return buildBackup();
  };

  it('units and plan come from the backup after choosing lb and finishing the pages', async () => {
    const backup = await planBackup();
    expect(backup.tables.users[0]!.preferences.training_plan).not.toBeNull();
    await freshApp();
    await useSettingsStore.getState().update({ unit: 'imperial' }, { firstLaunch: true }); // chose lb
    await useSettingsStore.getState().update({ onboarded_at: Date.now(), plan_safety_ok_at: Date.now() }); // finished the pages
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }]); // and trained once before thinking of the backup
    await restoreBackup(backup);
    await useSettingsStore.getState().load();
    const s = useSettingsStore.getState();
    expect(s.unit).toBe('metric');
    expect(s.training_plan?.days).toHaveLength(2);
    expect(s.rest_presets).toEqual([75]);
  });

  it('a local user who changed a real setting keeps it as before', async () => {
    const backup = await planBackup();
    await freshApp();
    await useSettingsStore.getState().update({ unit: 'imperial', onboarded_at: Date.now(), default_rest_seconds: 150 });
    await restoreBackup(backup);
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState()).toMatchObject({ unit: 'imperial', default_rest_seconds: 150, training_plan: null });
  });

  it('never brings old settings back over ones changed here, also when they are the defaults again', async () => {
    const backup = await planBackup(); // with a plan, in kg
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    await useSettingsStore.getState().update({ training_plan: null, rest_presets: [], unit: 'imperial' });
    await restoreBackup(backup);
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState()).toMatchObject({ unit: 'imperial', training_plan: null, rest_presets: [] });
  });

  it('settings that came from a backup are the user’s own: an older backup doesn’t replace them', async () => {
    const older = await planBackup();
    await useSettingsStore.getState().update({ rest_presets: [100] });
    const newer = await buildBackup();
    await freshApp();
    await restoreBackup(newer);
    await restoreBackup(older);
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState().rest_presets).toEqual([100]);
  });

  it('a fresh install that was never edited still takes the backup’s settings', async () => {
    const backup = await planBackup();
    await freshApp();
    await restoreBackup(backup);
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState().rest_presets).toEqual([75]);
  });
});

describe('writes during a backup or restore', () => {
  it('a set edited while a backup is being restored is kept', async () => {
    const { setIds } = await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    const backup = await buildBackup();
    const { updateSet } = await import('../src/db/repositories/workouts');
    const restoring = restoreBackup(backup);
    await updateSet(setIds[0]!, { weight_kg: 72.5 });
    await restoring;
    expect((await rows('sets')).find((r) => r.id === setIds[0])!.weight_kg).toBe(72.5);
  });
});

describe('automatic backups', () => {
  const at = (iso: string) => vi.setSystemTime(new Date(iso)); // local time
  const names = () => new Directory(FOLDER).list().map((f) => f.name).sort();
  const turnOn = async () => {
    await setMeta('auto_backup_dir', FOLDER);
    await setMeta('auto_backup_enabled', '1');
  };
  const eat = (localDate: string) => quickAdd({ kcal: 100, protein_g: 5, name: null, meal: 'snacks', localDate });
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:30:00') }));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    Directory.nextPick = null;
  });

  it('never deletes a backup from before a reinstall when the same folder is picked again', async () => {
    at('2026-12-24T09:00:00');
    await turnOn();
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    await runAutoBackup({ force: true });
    const good = 'gymlog-backup-2026-12-24_090000.json';
    expect(names()).toEqual([good]);

    await freshApp(); // "uninstall + reinstall", then pick the folder before restoring
    at('2026-12-24T19:00:00');
    Directory.nextPick = FOLDER;
    expect(await chooseAutoBackupFolder()).toBe(true);
    expect(names()).toEqual([good, 'gymlog-backup-2026-12-24_190000.json']);

    const parsed = parseBackup(await new File(new Directory(FOLDER), good).text());
    const stats = await restoreBackup(parsed.ok ? parsed.backup : (null as never));
    expect(stats.added).toBeGreaterThan(0);
    // What was restored is saved the next time the app opens, although nothing was edited.
    at('2026-12-24T19:05:00');
    expect(await runAutoBackup()).toBe(true);
    expect(names()).toEqual([good, 'gymlog-backup-2026-12-24_190500.json']);
  });

  it('keeps the file it just wrote when the phone’s clock is far behind', async () => {
    const dir = new Directory(FOLDER);
    for (let m = 1; m <= 14; m++) dir.createFile(`gymlog-backup-${2025 + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12) + 1).padStart(2, '0')}-15_1200.json`);
    for (let d = 1; d <= 14; d++) dir.createFile(`gymlog-backup-2026-12-${String(d).padStart(2, '0')}_1200.json`);
    await turnOn();
    at('2020-01-01T10:00:00');
    expect(await runAutoBackup({ force: true })).toBe(true);
    expect(names()).toContain('gymlog-backup-2020-01-01_100000.json');
  });

  it('goes on after the clock was wrongly set to a later day', async () => {
    await turnOn();
    at('2027-06-01T10:00:00');
    await runAutoBackup({ force: true });
    at('2026-12-25T10:00:00');
    await eat('2026-12-25');
    await setMeta('auto_backup_enabled', '0');
    expect(await needsBackupReminder()).toBe(true); // a backup "in the future" is no recent backup
    await setMeta('auto_backup_enabled', '1');
    expect(await runAutoBackup()).toBe(true);
    expect(names()).toContain('gymlog-backup-2026-12-25_100000.json');
  });

  it('a failed write leaves no half file and keeps the good one', async () => {
    await turnOn();
    await runAutoBackup({ force: true });
    const good = names();
    at('2026-12-24T20:00:00');
    vi.spyOn(File.prototype, 'write').mockImplementation(() => {
      throw new Error('disk full');
    });
    expect(await runAutoBackup({ force: true })).toBe(false);
    expect(names()).toEqual(good);
  });

  it('works again after even the error could not be saved', async () => {
    await turnOn();
    const write = vi.spyOn(File.prototype, 'write').mockImplementation(() => {
      throw new Error('disk full');
    });
    const run = vi.spyOn(db, 'runAsync').mockRejectedValue(new Error('disk full'));
    expect(await runAutoBackup({ force: true })).toBe(false);
    write.mockRestore();
    run.mockRestore();
    expect(await runAutoBackup({ force: true })).toBe(true);
  });

  it('an old file that can’t be deleted doesn’t make the backup fail', async () => {
    await turnOn();
    new Directory(FOLDER).createFile('gymlog-backup-2026-12-24_0900.json');
    vi.spyOn(File.prototype, 'delete').mockImplementation(() => {
      throw new Error('not allowed');
    });
    expect(await runAutoBackup({ force: true })).toBe(true);
    expect(await getMeta('auto_backup_error')).toBeNull();
    expect(await getMeta('last_auto_backup_at')).toBe(String(Date.now()));
  });

  it('writes to the chosen folder and clears old files, but never other ones', async () => {
    const dir = new Directory(FOLDER);
    for (let d = 10; d <= 28; d++) dir.createFile(`gymlog-backup-2026-01-${d}_1200.json`).write('{}');
    dir.createFile('holiday-photo.jpg').write('x'); // not ours: never touched
    await setMeta('auto_backup_dir', FOLDER);
    await setMeta('auto_backup_enabled', '1');

    expect(await runAutoBackup({ force: true })).toBe(true);
    const names = dir.list().map((f) => f.name).sort();
    expect(names.filter((n) => n.startsWith('gymlog-backup-'))).toHaveLength(14); // the new one + 13 earlier days
    expect(names).toContain('holiday-photo.jpg');
    expect(names).toContain('gymlog-backup-2026-01-28_1200.json');
    expect(names).not.toContain('gymlog-backup-2026-01-10_1200.json');
    expect(await getMeta('last_backup_kind')).toBe('automatic');
  });

  it('runs once a day, only when something changed; one food entry is enough', async () => {
    await turnOn();
    await runAutoBackup({ force: true });
    at('2026-12-24T20:00:00');
    await eat('2026-12-24');
    expect(await runAutoBackup()).toBe(false); // already one today
    at('2026-12-25T08:00:00');
    expect(await runAutoBackup()).toBe(true);
    expect(await hasUnsavedChanges(Date.now())).toBe(false);
    at('2026-12-26T08:00:00');
    expect(await runAutoBackup()).toBe(false); // nothing changed since
    expect(names()).toEqual(['gymlog-backup-2026-12-24_183000.json', 'gymlog-backup-2026-12-25_080000.json']);
  });

  it('two runs at once write one file and both finish', async () => {
    await setMeta('auto_backup_dir', FOLDER);
    await setMeta('auto_backup_enabled', '1');
    expect(await Promise.all([runAutoBackup(), runAutoBackup()])).toEqual([true, false]);
    expect(new Directory(FOLDER).list()).toHaveLength(1);
  });

  it('is skipped when not due, and records an error instead of throwing when the folder fails', async () => {
    await setMeta('auto_backup_dir', FOLDER);
    await setMeta('auto_backup_enabled', '1');
    await runAutoBackup({ force: true });
    expect(await runAutoBackup()).toBe(false); // one today already

    const original = Directory.prototype.createFile;
    Directory.prototype.createFile = () => {
      throw new Error('permission revoked');
    };
    try {
      expect(await runAutoBackup({ force: true })).toBe(false);
      expect(await getMeta('auto_backup_error')).toMatch(/Choose it again/);
      expect(await needsBackupReminder()).toBe(false); // nothing logged, nothing to lose
    } finally {
      Directory.prototype.createFile = original;
    }
  });

  it('reminds only when there are finished workouts and no recent backup', async () => {
    expect(await needsBackupReminder()).toBe(false); // nothing logged yet
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    expect(await needsBackupReminder()).toBe(true);
    await setMeta('last_backup_at', String(Date.now()));
    expect(await needsBackupReminder()).toBe(false);
  });

  it('reminds someone who only logs food or weight too', async () => {
    await logWeight(80, '2026-10-26', '2026-10-26');
    expect(await needsBackupReminder()).toBe(true);
    await freshApp();
    await quickAdd({ kcal: 100, protein_g: 5, name: null, meal: 'snacks', localDate: '2026-10-26' });
    expect(await needsBackupReminder()).toBe(true);
  });
});

describe('picking and exporting files', () => {
  it('rejects a file that is not a Gym Log backup with a friendly message', async () => {
    const f = new File('file:///downloads/notes.json');
    f.write('{"hello":"world"}');
    File.nextPick = f;
    const result = await pickBackupFile();
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('isn’t a Gym Log backup') });
    File.nextPick = null;
  });

  it('shares a CSV with one row per logged set', async () => {
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }, { weight: 62.5, reps: 8 }]);
    await shareWorkoutsCsv();
    const last = shared.at(-1)!;
    expect(last.mimeType).toBe('text/csv');
    const csv = await new File(last.url).text();
    expect(csv.trim().split('\r\n')).toHaveLength(3); // header + 2 sets
    expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM: without it Excel garbles accented names
  });

  it('shares the food diary and the weigh-ins as CSV files with a byte-order mark', async () => {
    await quickAdd({ kcal: 300, protein_g: 20, name: '=cmd', meal: 'lunch', localDate: '2026-12-01' });
    await logWeight(80.5, '2026-12-01', '2026-12-01');
    await shareFoodCsv();
    const food = shared.at(-1)!;
    expect(food.url).toMatch(/gymlog-food-.*\.csv$/);
    const foodCsv = await new File(food.url).text();
    expect(foodCsv.charCodeAt(0)).toBe(0xfeff);
    expect(foodCsv.trim().split('\r\n')[1]).toMatch(/^2026-12-01,Lunch,'=cmd,,,,300,20,/);
    await shareWeightCsv();
    const weight = shared.at(-1)!;
    expect(weight.url).toMatch(/gymlog-weight-.*\.csv$/);
    const weightCsv = await new File(weight.url).text();
    expect(weightCsv.charCodeAt(0)).toBe(0xfeff);
    expect(weightCsv.slice(1).trim().split('\r\n')).toEqual(['Date,Weight (kg)', '2026-12-01,80.5']);
  });
});
