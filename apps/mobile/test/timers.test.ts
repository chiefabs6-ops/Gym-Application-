import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scheduled } from './mocks/expoNotifications';
import { useRestTimerStore } from '../src/state/restTimerStore';
import { useStopwatchStore } from '../src/state/stopwatchStore';
import { useActiveWorkoutStore } from '../src/state/activeWorkoutStore';
import { getRecord } from '../src/db/mutate';
import { freshApp, logWorkout } from './helpers';

const PLANK = '00000000-0000-4000-8000-000000000022';

beforeEach(async () => {
  await freshApp();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-26T12:00:00') });
});
afterEach(async () => {
  await useRestTimerStore.getState().stop();
  vi.useRealTimers();
});

const rest = () => useRestTimerStore.getState();
const remaining = () => (rest().endsAt! - Date.now()) / 1000;

describe('rest timer', () => {
  it('adds up two quick +30s taps and keeps one alert scheduled', async () => {
    await rest().start(60);
    await Promise.all([rest().adjust(30), rest().adjust(30)]);
    expect(remaining()).toBe(120);
    expect(scheduled.size).toBe(1);
    expect(scheduled.has(rest().notificationId!)).toBe(true);
  });

  it('leaves no alert behind when it is skipped while being scheduled', async () => {
    await Promise.all([rest().start(60), rest().stop()]);
    expect(rest().endsAt).toBeNull();
    expect(scheduled.size).toBe(0);
  });

  it('keeps the new rest when one is skipped and another starts straight away', async () => {
    await rest().start(60);
    await Promise.all([rest().stop(), rest().start(90)]);
    expect(remaining()).toBe(90);
    expect(scheduled.size).toBe(1);
  });
});

describe('stopwatch', () => {
  it('"Complete set" on the notification logs the time it measured', async () => {
    const w = await logWorkout(PLANK, [{ weight: null, reps: null, done: false }], { finish: false });
    useActiveWorkoutStore.setState({ sessionId: w.sessionId, startedAt: Date.now(), currentIndex: 0 });
    useStopwatchStore.getState().start(w.setIds[0]!);
    vi.setSystemTime(Date.now() + 42_000);
    expect(await useActiveWorkoutStore.getState().completeNextSet()).toBe(true);
    expect(await getRecord('sets', w.setIds[0]!)).toMatchObject({ duration_s: 42, is_completed: true });
    useActiveWorkoutStore.setState({ sessionId: null, startedAt: null });
  });

  it('only the set it runs for can stop it', () => {
    const sw = useStopwatchStore.getState();
    sw.start('plank');
    vi.setSystemTime(Date.now() + 42_000);
    expect(sw.stop('other')).toBe(0);
    expect(useStopwatchStore.getState().setId).toBe('plank');
    expect(sw.stop('plank')).toBe(42);
    expect(useStopwatchStore.getState().setId).toBeNull();
  });
});
