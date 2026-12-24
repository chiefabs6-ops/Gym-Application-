/** Text and sizes of the running-workout bar (WorkoutBar.tsx), kept free of React so they can be tested. */

/** Fixed height of the bar. The toast lifts itself by this much while the bar is on screen. */
export const WORKOUT_BAR_HEIGHT = 48;

/** The workout's name: the session title, else "Workout". */
export function barTitle(title: string | null | undefined): string {
  const t = title?.trim();
  return t ? t : 'Workout';
}

/** 74,000 ms → "1:14"; counts down, so a part second still shows the second it is in. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** "Rest 1:14", "Work 0:42", "Rest 1:14 paused". */
export function phaseText(name: 'Rest' | 'Work', remainingMs: number, paused: boolean): string {
  return `${name} ${formatCountdown(remainingMs)}${paused ? ' paused' : ''}`;
}

/** The one spoken label of the bar. It leaves the time out so a screen reader isn't told every second. */
export function barSpokenLabel(title: string | null | undefined): string {
  return `Workout running, ${barTitle(title)}. Tap to go back to it`;
}

/** Every tab but Workout itself. */
const BAR_PATHS = ['/history', '/routines', '/food', '/settings'];

/** The bar shows on every tab but the Workout tab, and only while a workout runs. Not on pages over the tabs. */
export const showWorkoutBar = (sessionId: string | null, pathname: string): boolean =>
  sessionId !== null && BAR_PATHS.includes(pathname);
