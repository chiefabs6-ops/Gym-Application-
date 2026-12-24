import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  BACKUP_FILE_PREFIX,
  BACKUP_FORMAT,
  BACKUP_VERSION,

  SYNC_TABLES,
  TABLE_SPECS,
  backupsToDelete,
  buildFoodCsv,
  buildWeightCsv,
  buildWorkoutCsv,
  countBackupRows,
  parseBackup,

  resolveWrite,
  toLocalDateKey,
  type BackupFile,
  type BackupTables,
  type SyncTable,
  type TelemetryPointRow,
  type VersionedRow,
} from '@gym/shared';
import { db, withDbLock } from '../db/client';
import { deleteMeta, getMeta, setMeta } from '../db/meta';
import { getUserId } from '../db/repositories/user';
import { fromSqlite, upsertRow } from '../db/rows';

/**
 * On-device backup, export and restore (ROADMAP 1.2). The phone is the only copy of the data
 * until cloud sync exists, so this is the user's safety net.
 *
 * - Backup file: every synced table in sync wire format (JSON), incl. tombstones, + telemetry.
 * - Restore: MERGE, never wipe. Rows are re-owned by this device's user and resolved with the
 *   same LWW/tombstone rules as sync (`resolveWrite`), so restoring an old file can't overwrite
 *   newer local edits, and importing the same file twice is a no-op.
 * - Auto backup: writes to a user-picked folder (persisted SAF permission) after each finished
 *   workout, and once a day when the app opens and something changed; keeps 14 days and one file per month.
 *
 * Restored rows are NOT added to the sync outbox; Phase 8.2 uploads the full local history on first sign-in.
 */

export const BACKUP_REMINDER_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
const FILE_PREFIX = BACKUP_FILE_PREFIX;

const appVersion = () => Constants.expoConfig?.version ?? 'unknown';
const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

/* ───────────────────────────── Build ───────────────────────────── */

async function readTables(): Promise<BackupTables> {
  const tables = {} as Record<SyncTable, unknown[]>;
  for (const table of SYNC_TABLES) {
    const raw = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${table}`);
    tables[table] = raw.map((r) => fromSqlite(table, r));
  }
  return tables as BackupTables;
}

export async function buildBackup(): Promise<BackupFile> {
  const userId = await getUserId();
  // Locked: no save can land between two table reads, so sets never go into the file without their workout.
  return withDbLock(async () => ({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: Date.now(),
    app_version: appVersion(),
    user_id: userId,
    tables: await readTables(),
    telemetry_points: await db.getAllAsync<TelemetryPointRow>(
      'SELECT session_id, recorded_at, lat, lng, altitude_m, heart_rate FROM telemetry_points',
    ),
  }));
}

async function markBackedUp(kind: 'shared' | 'automatic') {
  await setMeta('last_backup_at', String(Date.now()));
  await setMeta('last_backup_kind', kind);
}

function writeCacheFile(name: string, content: string): File {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  return file;
}

/* ───────────────────────────── Share / export ───────────────────────────── */

/** Opens the share sheet with a full JSON backup (Drive, email, Files…). */
export async function shareBackup(): Promise<void> {
  const file = writeCacheFile(`${FILE_PREFIX}${stamp()}.json`, JSON.stringify(await buildBackup()));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your Gym Log backup' });
  // Android can't tell us whether the user completed or cancelled the share; record it optimistically.
  await markBackedUp('shared');
}

/** Opens the share sheet with a spreadsheet of every logged set. */
export async function shareWorkoutsCsv(): Promise<void> {
  await shareCsv('workouts', 'Export workouts (CSV)', buildWorkoutCsv);
}

/** Opens the share sheet with a spreadsheet of the food diary. */
export async function shareFoodCsv(): Promise<void> {
  await shareCsv('food', 'Export food diary (CSV)', buildFoodCsv);
}

/** Opens the share sheet with a spreadsheet of the weigh-ins. */
export async function shareWeightCsv(): Promise<void> {
  await shareCsv('weight', 'Export body weight (CSV)', buildWeightCsv);
}

async function shareCsv(name: string, dialogTitle: string, build: (tables: BackupTables) => string): Promise<void> {
  const { tables } = await buildBackup();
  // Excel only reads a CSV as UTF-8 when it starts with a byte-order mark.
  const file = writeCacheFile(`gymlog-${name}-${stamp()}.csv`, `﻿${build(tables)}`);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle });
}

/* ───────────────────────────── Restore ───────────────────────────── */

export interface BackupSummary {
  exportedAt: number;
  appVersion: string;
  workouts: number;
  sets: number;
  routines: number;
  customExercises: number;
  foodEntries: number;
  foods: number;
  weighIns: number;
}

export type PickResult = { ok: true; backup: BackupFile; summary: BackupSummary; skippedTables: string[] } | { ok: false; error: string } | { ok: false; cancelled: true };

export function summarize(backup: BackupFile): BackupSummary {
  const live = <T extends { deleted_at: number | null }>(rows: T[]) => rows.filter((r) => r.deleted_at === null);
  return {
    exportedAt: backup.exported_at,
    appVersion: backup.app_version,
    workouts: live(backup.tables.workout_sessions).filter((s) => s.end_time !== null).length,
    sets: live(backup.tables.sets).filter((s) => s.is_completed).length,
    routines: live(backup.tables.workout_templates).length,
    customExercises: live(backup.tables.exercise_definitions).filter((e) => e.user_id !== null).length,
    foodEntries: live(backup.tables.food_log_entries).length,
    foods: live(backup.tables.foods).length,
    weighIns: live(backup.tables.body_metrics).length,
  };
}

/** Lets the user pick a backup file and validates it. Doesn't change any data. */
export async function pickBackupFile(): Promise<PickResult> {
  let picked: Awaited<ReturnType<typeof File.pickFileAsync>>;
  try {
    picked = await File.pickFileAsync(undefined, '*/*');
  } catch {
    return { ok: false, cancelled: true };
  }
  const file = Array.isArray(picked) ? picked[0] : picked;
  if (!file) return { ok: false, cancelled: true };
  const result = parseBackup(await file.text());
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, backup: result.backup, summary: summarize(result.backup), skippedTables: result.skippedTables };
}

export interface RestoreStats {
  added: number;
  updated: number;
  unchanged: number;
}


/** Merges a validated backup into the local database (single transaction). */
export async function restoreBackup(backup: BackupFile): Promise<RestoreStats> {
  const localUserId = await getUserId();
  const stats: RestoreStats = { added: 0, updated: 0, unchanged: 0 };
  /** A fresh install where nobody changed a setting yet; choosing kg or lb on the welcome pages doesn't count. */
  const untouched = (await getMeta('settings_pristine')) === '1';
  let tookSettings = false;

  await withDbLock(() => db.withTransactionAsync(async () => {
    for (const table of SYNC_TABLES) {
      const { strategy } = TABLE_SPECS[table];
      for (const original of backup.tables[table] as (Record<string, unknown> & VersionedRow & { id: string })[]) {
        // Re-own the data by this device's user. The backup's own user row becomes this device's user row.
        const row: Record<string, unknown> & VersionedRow & { id: string } =
          table === 'users'
            ? { ...original, id: localUserId }
            : 'user_id' in original && original.user_id !== null
              ? { ...original, user_id: localUserId }
              : original;

        const local = await db.getFirstAsync<VersionedRow & { created_at: number }>(
          `SELECT created_at, updated_at, deleted_at FROM ${table} WHERE id = ?`,
          [row.id],
        );
        // On a freshly installed app the backup's settings win even though the local row is newer, so units and
        // preferences come back too. Settings someone changed on this phone are never replaced by older ones.
        const pristineUser = table === 'users' && local !== null && (untouched || local.created_at === local.updated_at);
        const decision = pristineUser ? 'update' : resolveWrite({ strategy, op: 'update', existing: local, incoming: row });
        if (decision === 'insert' || decision === 'update') {
          // Skip writes that wouldn't change anything (same updated_at), so re-imports report "unchanged".
          if (decision === 'update' && local && local.updated_at === row.updated_at && local.deleted_at === row.deleted_at) {
            stats.unchanged++;
            continue;
          }
          await upsertRow(db, table, row);
          stats[decision === 'insert' ? 'added' : 'updated']++;
          if (table === 'users') tookSettings = true;
        } else {
          stats.unchanged++;
        }
      }
    }

    for (const p of backup.telemetry_points) {
      await db.runAsync(
        `INSERT OR IGNORE INTO telemetry_points (session_id, recorded_at, lat, lng, altitude_m, heart_rate, uploaded)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
        [p.session_id, p.recorded_at, p.lat, p.lng, p.altitude_m, p.heart_rate],
      );
    }
  }));

  if (tookSettings) await deleteMeta('settings_pristine'); // from now on these are the user's own settings
  // Restored rows keep their old edit times, so they don't look like a change: make the next automatic backup due.
  if (stats.added + stats.updated > 0) await deleteMeta('last_auto_backup_at');
  return stats;
}

/* ───────────────────────────── Automatic backups ───────────────────────────── */

export interface BackupStatus {
  lastBackupAt: number | null;
  lastBackupKind: string | null;
  autoEnabled: boolean;
  autoFolderLabel: string | null;
  autoError: string | null;
}

/** Human-readable folder name from a SAF tree URI (".../tree/primary%3ADocuments%2FGymLog"). */
export function folderLabel(uri: string | null): string | null {
  if (!uri) return null;
  const decoded = decodeURIComponent(uri.split('/tree/').pop() ?? uri);
  return decoded.replace(/^primary:/, 'Phone storage/').replace(/^[0-9A-F]{4}-[0-9A-F]{4}:/, 'SD card/') || decoded;
}

export async function getBackupStatus(): Promise<BackupStatus> {
  const [at, kind, dir, enabled, error] = await Promise.all([
    getMeta('last_backup_at'),
    getMeta('last_backup_kind'),
    getMeta('auto_backup_dir'),
    getMeta('auto_backup_enabled'),
    getMeta('auto_backup_error'),
  ]);
  return {
    lastBackupAt: at ? Number(at) : null,
    lastBackupKind: kind,
    autoEnabled: enabled === '1' && !!dir,
    autoFolderLabel: folderLabel(dir),
    autoError: error,
  };
}

/** Prompts for a folder, remembers it, and writes a first backup there straight away. */
export async function chooseAutoBackupFolder(): Promise<boolean> {
  let dirUri: string;
  try {
    dirUri = (await Directory.pickDirectoryAsync()).uri;
  } catch {
    return false; // cancelled
  }
  // Picking the same folder again (after an error) changes nothing about which files are ours to clear.
  if (dirUri !== (await getMeta('auto_backup_dir')) || !(await getMeta('auto_backup_since'))) await setMeta('auto_backup_since', stamp());
  await setMeta('auto_backup_dir', dirUri);
  await setMeta('auto_backup_enabled', '1');
  await runAutoBackup({ force: true });
  return true;
}

export async function setAutoBackupEnabled(enabled: boolean): Promise<void> {
  await setMeta('auto_backup_enabled', enabled ? '1' : '0');
}

/** True when anything that goes into a backup was added, changed or deleted after `since` (null = never backed up). */
export async function hasUnsavedChanges(since: number | null): Promise<boolean> {
  for (const table of SYNC_TABLES) {
    if (await db.getFirstAsync(`SELECT 1 FROM ${table} WHERE updated_at > ? LIMIT 1`, [since ?? 0])) return true;
  }
  return false;
}

let autoBackups: Promise<unknown> = Promise.resolve();

/**
 * Writes a backup to the chosen folder if auto-backup is on and one is due: the last one is from an earlier day and
 * something changed since (or `force`). One at a time, so opening the app and finishing a workout together can't
 * write two files. Never throws: failures (folder deleted, permission revoked) are recorded for the UI.
 */
export function runAutoBackup(opts: { force?: boolean } = {}): Promise<boolean> {
  const run = autoBackups.then(() => autoBackup(opts));
  autoBackups = run;
  return run;
}

/** Clears old automatic backups. Best effort: a file that can't be deleted must not make a good backup look failed. */
async function pruneBackups(dir: Directory, justWritten: string): Promise<void> {
  try {
    const since = await getMeta('auto_backup_since');
    const files = dir.list().filter((e): e is File => e instanceof File);
    const old = new Set(backupsToDelete(files.map((f) => f.name)));
    for (const f of files) {
      if (!old.has(f.name) || f.name === justWritten || (since && f.name < FILE_PREFIX + since)) continue;
      try {
        f.delete();
      } catch {
        // tried again after the next backup
      }
    }
  } catch {
    // the folder can't be listed now; tried again after the next backup
  }
}

async function autoBackup({ force = false }: { force?: boolean }): Promise<boolean> {
  let unfinished: File | null = null;
  try {
    const [dirUri, enabled, lastAt] = await Promise.all([
      getMeta('auto_backup_dir'),
      getMeta('auto_backup_enabled'),
      getMeta('last_auto_backup_at'),
    ]);
    if (!dirUri || enabled !== '1') return false;
    const startedAt = Date.now();
    if (!force) {
      // A time in the future means the phone's clock was wrong then: ignore it, or backups would stop until that day.
      const last = lastAt && Number(lastAt) <= startedAt ? Number(lastAt) : null;
      if (last !== null && toLocalDateKey(new Date(last)) === toLocalDateKey(new Date(startedAt))) return false;
      if (!(await hasUnsavedChanges(last))) return false;
    }

    // Built before the folder is touched, so a failure here can't leave an empty file or lose an existing one.
    const content = JSON.stringify(await buildBackup());
    const dir = new Directory(dirUri);
    const file = (unfinished = dir.createFile(`${FILE_PREFIX}${stamp()}.json`, 'application/json'));
    file.write(content);
    unfinished = null;

    await markBackedUp('automatic');
    // When it started, not when it ended: a change saved meanwhile may not be in the file.
    await setMeta('last_auto_backup_at', String(startedAt));
    await deleteMeta('auto_backup_error');
    // Old files go only now, after the new one is written.
    await pruneBackups(dir, file.name);
    return true;
  } catch (err) {
    try {
      unfinished?.delete(); // half a file would count as that day's newest backup and push out a good one
    } catch {
      // nothing more to do
    }
    const message = `Couldn’t write to the backup folder. Choose it again. (${String(err).slice(0, 120)})`;
    await setMeta('auto_backup_error', message).catch(() => undefined); // phone full: must not block later backups
    return false;
  }
}

/** Show the reminder when there is anything to lose (workouts, food or weigh-ins) but no recent backup. */
export async function needsBackupReminder(): Promise<boolean> {
  const status = await getBackupStatus();
  if (status.autoEnabled && !status.autoError) return false;
  const age = status.lastBackupAt === null ? Infinity : Date.now() - status.lastBackupAt;
  if (age >= 0 && age < BACKUP_REMINDER_AFTER_MS) return false; // below 0: saved while the clock was wrong
  const row = await db.getFirstAsync<{ any_data: number }>(
    `SELECT EXISTS (SELECT 1 FROM workout_sessions WHERE end_time IS NOT NULL AND deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM food_log_entries WHERE deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM body_metrics WHERE deleted_at IS NULL) AS any_data`,
  );
  return row?.any_data === 1;
}
