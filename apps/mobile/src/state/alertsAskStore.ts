import { Linking } from 'react-native';
import { create } from 'zustand';
import { getMeta, setMeta } from '../db/meta';
import { canAskForNotifications, ensureNotificationPermission, hasNotificationPermission } from '../services/notifications';

/**
 * The one-time "may we show alerts?" question (see components/AlertsAsk.tsx). It opens when the first rest timer or
 * interval countdown starts and alerts are neither allowed nor asked about yet. The timer never waits for the answer.
 */
interface AlertsAskState {
  open: boolean;
  /** Goes up each time the user allows alerts, so running timers can schedule their alert (they subscribe to it). */
  grants: number;
  show: () => void;
  hide: () => void;
}

export const useAlertsAskStore = create<AlertsAskState>()((set) => ({
  open: false,
  grants: 0,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));

/** Call when a rest timer or interval countdown starts. Opens the question only when it was never asked. */
export async function askForAlertsOnce(): Promise<void> {
  if ((await getMeta('alerts_asked_at')) !== null) return;
  if (await hasNotificationPermission()) return;
  useAlertsAskStore.getState().show();
}

/** "Turn on alerts" or "Not now". Either way it is remembered first, so the question never comes twice. */
export async function answerAlertsAsk(accept: boolean): Promise<void> {
  useAlertsAskStore.getState().hide();
  await setMeta('alerts_asked_at', String(Date.now()));
  if (!accept) return;
  // Refused in the past: Android stays silent now, so the button would seem broken. Its settings page still works.
  if (!(await hasNotificationPermission()) && !(await canAskForNotifications())) return Linking.openSettings();
  if (await ensureNotificationPermission()) useAlertsAskStore.setState((s) => ({ grants: s.grants + 1 }));
}
