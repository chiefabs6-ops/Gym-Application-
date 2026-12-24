import { SensorType, useAnimatedReaction, useAnimatedSensor, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { clamp } from './timeline';

/**
 * Reads how the phone is held, while it is on screen. However you hold it becomes the middle after a moment,
 * so it works lying on a bench too. Mount it only when needed: the sensor stops when this unmounts.
 */
export function TiltReader({ out }: { out: SharedValue<{ x: number; y: number }> }) {
  const middle = useSharedValue<{ x: number; y: number } | null>(null);
  const { sensor } = useAnimatedSensor(SensorType.GRAVITY, { interval: 16 });
  useAnimatedReaction(
    () => sensor.value,
    (now, before) => {
      const g = { x: now.x, y: now.y };
      if (g.x === 0 && g.y === 0) return; // no sensor, or not started yet
      const rest = middle.value ?? g;
      middle.value = { x: rest.x + (g.x - rest.x) * 0.012, y: rest.y + (g.y - rest.y) * 0.012 };
      const was = before ? out.value : { x: 0, y: 0 };
      out.value = { x: was.x + (clamp((g.x - rest.x) / -3.6, -1, 1) - was.x) * 0.22, y: was.y + (clamp((g.y - rest.y) / 3.6, -1, 1) - was.y) * 0.22 };
    },
  );
  return null;
}
