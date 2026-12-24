/** Finishing a workout: what the sheet offers, and when the workout really ended. */

/** With nothing ticked there is nothing to save: the sheet offers to discard instead. */
export const finishMode = (completedSets: number): 'empty' | 'normal' => (completedSets === 0 ? 'empty' : 'normal');

const FORGOTTEN_AFTER_MS = 60 * 60 * 1000;

/** "Forgot to tap Finish?": the time of the last ticked set when that is an hour or more ago, else null. */
export const suggestedEnd = (lastTickedAt: number | null, now: number): number | null =>
  lastTickedAt !== null && now - lastTickedAt >= FORGOTTEN_AFTER_MS ? lastTickedAt : null;
