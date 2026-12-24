import { openDatabaseSync } from 'expo-sqlite';

/**
 * Single shared connection. enableChangeListener powers useLiveQuery's reactivity.
 * Call initDatabase() (src/db/migrations.ts) before any query.
 */
export const db = openDatabaseSync('gym.db', { enableChangeListener: true });

let lockChain: Promise<unknown> = Promise.resolve();

/**
 * Runs `task` once every earlier locked task has finished. Everything that opens a transaction must go through
 * this: there is one connection, so a second BEGIN fails and its ROLLBACK would undo the first transaction.
 * Never call it from inside a locked task (deadlock).
 */
export function withDbLock<T>(task: () => Promise<T>): Promise<T> {
  const run = lockChain.then(task);
  lockChain = run.catch(() => undefined);
  return run;
}
