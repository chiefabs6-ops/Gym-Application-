import type { PreviousSource } from '@gym/shared';
import { PREVIOUS_SETS_SQL, previousSetsParams, type PreviousSet } from './matchPrevious';
import { useLiveQuery } from './useLiveQuery';

export type { PreviousSet } from './matchPrevious';

/**
 * Last time's sets for an exercise. Pair them with the current sets through `matchPrevious` (warm-ups with
 * warm-ups). With source 'same_routine' only sessions started from the same routine count; workouts without a
 * routine fall back to the last session. `occurrence`: which one, when the exercise is in the workout twice.
 */
export function usePreviousPerformance(
  exerciseId: string,
  currentSessionId: string,
  source: PreviousSource = 'last_session',
  templateId: string | null = null,
  occurrence: number | null = null,
): PreviousSet[] {
  const { data } = useLiveQuery<PreviousSet>(
    PREVIOUS_SETS_SQL,
    previousSetsParams({
      exerciseId,
      excludeSessionId: currentSessionId,
      templateId: source === 'same_routine' ? templateId : null,
      occurrence,
    }),
    ['sets', 'session_exercises', 'workout_sessions'],
  );
  return data;
}
