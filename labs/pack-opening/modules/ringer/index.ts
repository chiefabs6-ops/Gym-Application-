import { requireOptionalNativeModule } from 'expo-modules-core';

const native = requireOptionalNativeModule<{ isLoud(): boolean; fastScreen(): void }>('Ringer');

/** False when the phone is on silent or vibrate: no sounds then. */
export function phoneIsLoud(): boolean {
  try {
    return native?.isLoud() ?? true;
  } catch {
    return true;
  }
}

/** Asks for the screen's 120-a-second mode while this app is open. */
export function fastScreen(): void {
  try {
    native?.fastScreen();
  } catch {
    // The usual speed is fine too.
  }
}
