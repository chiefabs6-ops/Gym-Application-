import { beforeEach, describe, expect, it } from 'vitest';
import { permission, resetPermission, scheduled } from './mocks/expoNotifications';
import { Linking } from './mocks/reactNative';
import { getMeta } from '../src/db/meta';
import { createRecord } from '../src/db/mutate';
import { isNewUser, getUserId } from '../src/db/repositories/user';
import { createTemplate } from '../src/db/repositories/templates';
import { createExercise } from '../src/db/repositories/exercises';
import { quickAdd } from '../src/db/repositories/food';
import { logWeight } from '../src/db/repositories/body';
import { buildBackup, restoreBackup } from '../src/services/backup';
import { configureNotifications, ensureNotificationPermission } from '../src/services/notifications';
import { answerAlertsAsk, askForAlertsOnce, useAlertsAskStore } from '../src/state/alertsAskStore';
import { completeOnboarding, defaultUnitForLocale, leaveWelcome, settleOnboarding, useOnboardingStore } from '../src/state/onboardingStore';
import { useIntervalRunStore } from '../src/state/intervalRunStore';
import { useRestTimerStore } from '../src/state/restTimerStore';
import { getSettings, useSettingsStore } from '../src/state/settingsStore';
import { BENCH, freshApp, logWorkout } from './helpers';

beforeEach(async () => {
  resetPermission();
  scheduled.clear();
  useAlertsAskStore.setState({ open: false, grants: 0 });
  useOnboardingStore.setState({ welcome: false, next: null });
  await useRestTimerStore.getState().stop();
  await freshApp();
});

describe('isNewUser', () => {
  it('is true on an empty database', async () => {
    expect(await isNewUser()).toBe(true);
  });

  it('is false once the pages are done', async () => {
    await completeOnboarding();
    expect(await isNewUser()).toBe(false);
  });

  it.each([
    ['a routine', () => createTemplate('Push', [])],
    ['a food entry', () => quickAdd({ kcal: 100, protein_g: 5, name: null, meal: 'snacks', localDate: '2026-12-24' })],
    ['a weigh-in', () => logWeight(80, '2026-12-24', '2026-12-24')],
    ['a workout', () => logWorkout(BENCH, [{ weight: 60, reps: 10 }])],
    ['a started workout', () => logWorkout(BENCH, [{ weight: 60, reps: 10 }], { finish: false })],
    ['an own exercise', () => createExercise({ name: 'Zercher squat', primary_muscle: 'quads', equipment: 'barbell', tracking_type: 'weight_reps' })],
    [
      'an own food',
      async () =>
        createRecord('foods', { user_id: await getUserId(), name: 'Oats', brand: null, barcode: null, source: 'custom', basis: 'g', kcal: 375, protein_g: 11,
          carbs_g: 60, fat_g: 8, fibre_g: null, sugars_g: null, sat_fat_g: null, salt_g: null, servings: [], archived_at: null }),
    ],
  ])('is false with %s', async (_name, add) => {
    await add();
    expect(await isNewUser()).toBe(false);
  });

  it('is false after a backup was restored', async () => {
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    const backup = await buildBackup();
    await freshApp();
    expect(await isNewUser()).toBe(true);
    await restoreBackup(backup);
    expect(await isNewUser()).toBe(false);
  });

  it('ignores deleted data', async () => {
    const routine = await createTemplate('Push', []);
    const { deleteRecord } = await import('../src/db/mutate');
    await deleteRecord('workout_templates', routine.id);
    expect(await isNewUser()).toBe(true);
  });
});

describe('startup decision', () => {
  it('shows the pages to a new user and leaves the stamp alone', async () => {
    expect(await settleOnboarding()).toBe(true);
    expect(useOnboardingStore.getState().welcome).toBe(true);
    expect(getSettings().onboarded_at).toBeNull();
  });

  it('quietly marks someone who updated the app with data', async () => {
    await createTemplate('Push', []);
    expect(await settleOnboarding()).toBe(false);
    expect(useOnboardingStore.getState().welcome).toBe(false);
    expect(getSettings().onboarded_at).not.toBeNull();
    await useSettingsStore.getState().load(); // saved, not just in memory
    expect(getSettings().onboarded_at).not.toBeNull();
  });

  it('doesn’t show the pages to someone who only changed settings before the update', async () => {
    await useSettingsStore.getState().update({ default_rest_seconds: 150 });
    expect(await settleOnboarding()).toBe(false);
  });

  it('comes back with the unit already chosen when the app was closed half-way', async () => {
    await settleOnboarding();
    expect(useOnboardingStore.getState().unit).toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    await useSettingsStore.getState().update({ unit: 'metric' }, { firstLaunch: true }); // Next
    expect(await settleOnboarding()).toBe(true);
    expect(useOnboardingStore.getState().unit).toBe('metric');
  });

  it('never shows the pages again once they were done', async () => {
    await completeOnboarding();
    expect(await settleOnboarding()).toBe(false);
  });

  it('leaving opens the tabs and hands over the next route once', () => {
    useOnboardingStore.setState({ welcome: true });
    leaveWelcome('/plan/generate');
    expect(useOnboardingStore.getState()).toMatchObject({ welcome: false, next: '/plan/generate' });
  });
});

describe('default unit', () => {
  it('uses pounds in the US, Liberia and Myanmar only', () => {
    for (const l of ['en-US', 'en_US', 'en-LR', 'my-MM', 'es-US-u-nu-latn']) expect(defaultUnitForLocale(l)).toBe('imperial');
    for (const l of ['en-GB', 'pl-PL', 'de', 'zh-Hans-CN', '', null, undefined]) expect(defaultUnitForLocale(l)).toBe('metric');
  });
});

describe('asking for alerts', () => {
  const rest = () => useRestTimerStore.getState();
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const ask = () => useAlertsAskStore.getState().open;
  const needsAsk = () => {
    permission.status = 'undetermined';
  };

  it('does not ask at startup any more', async () => {
    needsAsk();
    await configureNotifications();
    expect(permission.requests).toBe(0);
    expect(ask()).toBe(false);
  });

  it('opens one question when the first rest starts, and the rest starts at once', async () => {
    needsAsk();
    await rest().start(60);
    await flush();
    expect(rest().endsAt).not.toBeNull();
    expect(ask()).toBe(true);
    expect(permission.requests).toBe(0); // Android's own question waits for "Turn on alerts"
  });

  it('"Not now" is remembered and the question never comes back', async () => {
    needsAsk();
    await rest().start(60);
    await flush();
    await answerAlertsAsk(false);
    expect(ask()).toBe(false);
    expect(permission.requests).toBe(0);
    expect(await getMeta('alerts_asked_at')).not.toBeNull();

    await rest().start(60);
    await askForAlertsOnce();
    expect(ask()).toBe(false);
    await useSettingsStore.getState().load(); // also after a restart
    await askForAlertsOnce();
    expect(ask()).toBe(false);
  });

  it('"Turn on alerts" asks Android once, even over many rests', async () => {
    needsAsk();
    await rest().start(60);
    await flush();
    await answerAlertsAsk(true);
    expect(permission.requests).toBe(1);
    expect(await getMeta('alerts_asked_at')).not.toBeNull();
    for (let i = 0; i < 3; i++) await rest().start(60);
    await flush();
    expect(ask()).toBe(false);
    expect(permission.requests).toBe(1);
  });

  it('never asks when alerts are already allowed', async () => {
    await rest().start(60);
    await askForAlertsOnce();
    expect(ask()).toBe(false);
    expect(permission.requests).toBe(0);
    expect(await getMeta('alerts_asked_at')).toBeNull();
  });

  it('is about this phone: a backup from another one neither answers it nor asks it again', async () => {
    needsAsk();
    await answerAlertsAsk(true); // the old phone
    await logWorkout(BENCH, [{ weight: 60, reps: 10 }]);
    const backup = await buildBackup();
    await freshApp(); // the new phone
    resetPermission();
    needsAsk();
    await restoreBackup(backup);
    await rest().start(60);
    await flush();
    expect(ask()).toBe(true);
    await answerAlertsAsk(false);
    await restoreBackup(backup);
    await askForAlertsOnce();
    expect(ask()).toBe(false);
  });

  it('opens the phone’s settings when Android won’t ask any more', async () => {
    permission.status = 'denied';
    permission.canAskAgain = false;
    const before = Linking.opened;
    await answerAlertsAsk(true);
    expect(permission.requests).toBe(0);
    expect(Linking.opened).toBe(before + 1);
  });

  it('a refusal in Android’s question is final: the rest keeps running and nothing is scheduled', async () => {
    needsAsk();
    permission.grantOnRequest = false;
    await rest().start(60);
    await flush();
    await answerAlertsAsk(true);
    expect(rest().endsAt).not.toBeNull();
    expect(scheduled.size).toBe(0);
    expect(await ensureNotificationPermission()).toBe(false);
    expect(permission.requests).toBe(1); // it can't ask again
  });

  it('schedules the alert of a rest that was already running when alerts were allowed', async () => {
    needsAsk();
    await rest().start(60);
    await flush();
    expect(scheduled.size).toBe(0);
    expect(rest().notificationId).toBeNull();
    await answerAlertsAsk(true);
    await flush();
    expect(scheduled.size).toBe(1);
    expect(rest().notificationId).not.toBeNull();
  });

  it('an interval countdown asks too, and gets its alerts once allowed', async () => {
    needsAsk();
    const { sessionId, sessionExerciseId, setIds } = await logWorkout('00000000-0000-4000-8000-000000000022', [{ weight: null, reps: null, done: false }], { finish: false });
    const { useActiveWorkoutStore } = await import('../src/state/activeWorkoutStore');
    const { updateSet } = await import('../src/db/repositories/workouts');
    await updateSet(setIds[0]!, { duration_s: 30 });
    useActiveWorkoutStore.setState({ sessionId });
    expect(await useIntervalRunStore.getState().start(sessionExerciseId, setIds[0]!)).toBe(true);
    await flush();
    expect(ask()).toBe(true);
    expect(scheduled.size).toBe(0);
    await answerAlertsAsk(true);
    await flush();
    expect(scheduled.size).toBeGreaterThan(0);
    await useIntervalRunStore.getState().cancel();
    useActiveWorkoutStore.setState({ sessionId: null });
  });
});
