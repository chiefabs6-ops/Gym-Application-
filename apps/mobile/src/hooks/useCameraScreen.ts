import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useCameraPermissions } from 'expo-camera';

/** Camera permission, read again when the app comes back: it may have been switched on in Android's Settings. */
export function useCameraAccess() {
  const [permission, request, read] = useCameraPermissions();
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && void latest.current().catch(() => undefined));
    return () => sub.remove();
  }, []);
  return [permission, request] as const;
}

/** `current` is true once the screen has closed, for work that finishes after that. */
export function useGone() {
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return gone;
}
