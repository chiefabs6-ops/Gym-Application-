import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { usePathname } from 'expo-router';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useEffect } from 'react';
import { useActiveWorkoutStore } from '../state/activeWorkoutStore';
import { colors } from '../theme';

/** The three glows: emerald (top left), teal (right), steel (bottom). Centres are fractions of the screen; radii are fractions of its width. */
const GLOWS = [
  { id: 'g1', color: '#0B5C47', cx: 0.13, cy: 0.09, r: 0.6 },
  { id: 'g2', color: '#0F4C5C', cx: 0.95, cy: 0.5, r: 0.55 },
  { id: 'g3', color: '#1E3A5F', cx: 0.42, cy: 0.97, r: 0.62 },
] as const;

const DRIFT_MS = 14_000;
/** The workout screen is where you read numbers, so the glow is calmer there. */
const WORKOUT_OPACITY = 0.6;

/**
 * The app's background: a near-black ground lit by soft colour glows (screens are transparent, cards are
 * smoked glass). It drifts slowly and stops when the phone's reduce-motion setting is on. Rendered once behind
 * the tabs (tabs layout), and by each pushed stack screen and the full-screen exercise picker, since stack
 * screens stay opaque so a pushed screen never shows the one below.
 */
export function GlowBackground() {
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const pathname = usePathname();
  const inWorkout = useActiveWorkoutStore((s) => s.sessionId !== null) && pathname === '/';

  const drift = useSharedValue(0);
  const dim = useSharedValue(inWorkout ? WORKOUT_OPACITY : 1);

  useEffect(() => {
    if (reduceMotion) {
      drift.value = 0;
      return;
    }
    drift.value = withRepeat(withTiming(1, { duration: DRIFT_MS, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduceMotion, drift]);

  useEffect(() => {
    dim.value = withTiming(inWorkout ? WORKOUT_OPACITY : 1, { duration: reduceMotion ? 0 : 400 });
  }, [inWorkout, reduceMotion, dim]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: dim.value,
    transform: [{ translateX: drift.value * 30 }, { translateY: drift.value * 24 }],
  }));

  // Drawn 60px larger than the screen on each side so the drift never shows an edge.
  const pad = 60;
  const w = width + pad * 2;
  const h = height + pad * 2;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]}>
      <Animated.View style={[{ position: 'absolute', left: -pad, top: -pad, width: w, height: h }, glowStyle]}>
        <Svg width={w} height={h}>
          <Defs>
            {GLOWS.map((g) => (
              <RadialGradient key={g.id} id={g.id} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={g.color} stopOpacity={1} />
                <Stop offset="1" stopColor={g.color} stopOpacity={0} />
              </RadialGradient>
            ))}
          </Defs>
          {GLOWS.map((g) => (
            <Circle key={g.id} cx={pad + g.cx * width} cy={pad + g.cy * height} r={g.r * width} fill={`url(#${g.id})`} />
          ))}
        </Svg>
      </Animated.View>
    </View>
  );
}
