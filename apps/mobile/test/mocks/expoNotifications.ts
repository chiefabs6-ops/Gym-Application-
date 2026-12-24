export const AndroidImportance = { HIGH: 4 };
export const AndroidAudioUsage = { ALARM: 4 };
export const AndroidAudioContentType = { SONIFICATION: 4 };
export const AndroidNotificationVisibility = { PUBLIC: 1 };
export const SchedulableTriggerInputTypes = { TIME_INTERVAL: 'timeInterval', DATE: 'date' };
export const setNotificationHandler = () => undefined;
export const setNotificationChannelAsync = async () => null;
export const deleteNotificationChannelAsync = async () => undefined;
/** What the phone says about alerts, for tests. `requests` counts how often Android's own question was shown. */
export const permission = { status: 'granted' as 'granted' | 'denied' | 'undetermined', canAskAgain: true, grantOnRequest: true, requests: 0 };
export const resetPermission = () => Object.assign(permission, { status: 'granted', canAskAgain: true, grantOnRequest: true, requests: 0 });
export const getPermissionsAsync = async () => ({ status: permission.status, canAskAgain: permission.canAskAgain });
export const requestPermissionsAsync = async () => {
  permission.requests++;
  if (permission.grantOnRequest) permission.status = 'granted';
  else permission.canAskAgain = false;
  return { status: permission.status, canAskAgain: permission.canAskAgain };
};
let n = 0;
/** Scheduled (not yet cancelled) notifications, for tests. */
export const scheduled = new Map<string, unknown>();
export const scheduleNotificationAsync = async (request: unknown) => {
  const id = `notif-${++n}`;
  scheduled.set(id, request);
  return id;
};
export const cancelScheduledNotificationAsync = async (id: string) => {
  scheduled.delete(id);
};
export const getPresentedNotificationsAsync = async () => [];
export const dismissNotificationAsync = async () => undefined;
