import { useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

/**
 * Fades its children in and out, and takes them away afterwards. Nothing in it can be touched before it is visible.
 * Not Reanimated's entering/exiting: on the new architecture those can leave React and Android counting different
 * children, which stops the app ("addViewAt: failed to insert view").
 */
export function Fade({ show, delay = 0, style, children }: { show: boolean; delay?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [kept, setKept] = useState(show);
  const [touchable, setTouchable] = useState(false);
  const opacity = useSharedValue(0);
  useEffect(() => {
    if (!show) {
      setTouchable(false);
      opacity.value = withTiming(0, { duration: 130 }, (done) => { if (done) runOnJS(setKept)(false); });
      return;
    }
    setKept(true);
    opacity.value = withDelay(delay, withTiming(1, { duration: 210 }));
    const id = setTimeout(() => setTouchable(true), delay + 60);
    return () => clearTimeout(id);
  }, [show, delay, opacity]);
  const look = useAnimatedStyle(() => ({ opacity: opacity.value }));
  if (!show && !kept) return null;
  return <Animated.View style={[style, look]} pointerEvents={show && touchable ? 'box-none' : 'none'}>{children}</Animated.View>;
}
