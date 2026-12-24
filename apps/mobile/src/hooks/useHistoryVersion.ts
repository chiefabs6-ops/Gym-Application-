import { HISTORY_VERSION_SQL } from '../db/repositories/stats';
import { useLiveQuery } from '../db/useLiveQuery';

/** Changes whenever a finished workout is edited, deleted or restored; an effect dependency for derived records. */
export function useHistoryVersion(): string {
  const { data } = useLiveQuery<{ v: string }>(HISTORY_VERSION_SQL, [], ['workout_sessions', 'session_exercises', 'sets']);
  return data[0]?.v ?? '';
}
