import { db } from './client';

export type MetaKey =
  | 'user_id'
  | 'pull_cursor'
  /** epoch ms of the last successful backup (manual share or automatic). */
  | 'last_backup_at'
  | 'last_backup_kind'
  /** epoch ms of the last automatic backup: decides when the next daily one is due. */
  | 'last_auto_backup_at'
  /** Persisted SAF tree URI of the auto-backup folder. */
  | 'auto_backup_dir'
  /** Name stamp of when that folder was picked. Older files there may be from before a reinstall: never deleted. */
  | 'auto_backup_since'
  | 'auto_backup_enabled'
  | 'auto_backup_error'
  /**
   * '1' from a fresh install until the user changes a setting themselves: a restore then lets the backup's settings
   * win. Missing on installs from before this existed.
   */
  | 'settings_pristine'
  /** When this phone was asked about alerts (epoch ms). About the phone, so never part of a backup. */
  | 'alerts_asked_at'
  /** Version of the bundled built-in food list last loaded into builtin_foods. */
  | 'builtin_foods_version';

export async function deleteMeta(key: MetaKey): Promise<void> {
  await db.runAsync('DELETE FROM sync_meta WHERE key = ?', [key]);
}

export async function getMeta(key: MetaKey): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_meta WHERE key = ?', [key]);
  return row?.value ?? null;
}

export async function setMeta(key: MetaKey, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}
