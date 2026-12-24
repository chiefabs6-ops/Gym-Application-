import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { addDatabaseChangeListener, type SQLiteBindValue } from 'expo-sqlite';
import { db } from './client';

/**
 * Reactive query: re-runs whenever any of `tables` changes (via SQLite's update hook).
 * Change bursts (e.g. a transaction touching many rows) are coalesced into one re-query. Android stops JS timers
 * while the app is in the background, so there the query runs straight away (the workout notification needs it).
 */
export function useLiveQuery<T>(
  sql: string,
  params: SQLiteBindValue[],
  tables: string[],
): { data: T[]; loading: boolean } {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const paramsKey = JSON.stringify(params);
  const tablesKey = tables.join(',');

  useEffect(() => {
    let cancelled = false;
    let scheduled: ReturnType<typeof setTimeout> | null = null;
    /** Runs one after another; a change that lands during a background run asks for another one. */
    let backgroundRun: 'idle' | 'running' | 'again' = 'idle';
    const watched = new Set(tablesKey.split(','));
    const boundParams = JSON.parse(paramsKey) as SQLiteBindValue[];

    const run = async () => {
      scheduled = null;
      const rows = await db.getAllAsync<T>(sql, boundParams);
      if (!cancelled) {
        setData(rows);
        setLoading(false);
      }
    };
    const runInBackground = async () => {
      if (backgroundRun !== 'idle') {
        backgroundRun = 'again';
        return;
      }
      try {
        do {
          backgroundRun = 'running';
          await run();
        } while ((backgroundRun as string) === 'again' && !cancelled);
      } finally {
        backgroundRun = 'idle';
      }
    };

    void run();
    const sub = addDatabaseChangeListener(({ tableName }) => {
      if (!watched.has(tableName)) return;
      if (AppState.currentState !== 'active') {
        if (scheduled) clearTimeout(scheduled);
        void runInBackground();
      } else if (!scheduled) scheduled = setTimeout(() => void run(), 16);
    });

    return () => {
      cancelled = true;
      if (scheduled) clearTimeout(scheduled);
      sub.remove();
    };
  }, [sql, paramsKey, tablesKey]);

  return { data, loading };
}
