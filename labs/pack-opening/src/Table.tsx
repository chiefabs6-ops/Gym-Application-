import { Circle, Fill, Group, Image, interpolateColors, RadialGradient, vec, type SkImage } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import type { PackInfo } from './sample';
import type { Size, Stage } from './stage';
import { GROUND, PACK } from './theme';

const SPOTS = [[0.13, 0.09, 0.7], [0.95, 0.5, 0.65], [0.42, 0.97, 0.76]] as const;

/** The table: Gym Log's three glows in the pack's colour, over faint engraved lines. Tilting shifts it a little. */
export function Table({ stage, packs, size, cloth }: { stage: Stage; packs: PackInfo[]; size: Size; cloth: SkImage }) {
  const { width, height } = size;
  const drape = useDerivedValue(() => {
    const { x, y } = stage.tilt.value;
    return [{ translateX: width / 2 - x * 26 - stage.pick.value * 34 }, { translateY: height * 0.74 - y * 26 }, { rotate: stage.clock.value / 90000 + stage.pick.value * 0.12 }, { translateX: -450 }, { translateY: -450 }];
  });
  return (
    <Group>
      <Fill color={GROUND} />
      {SPOTS.map((s, i) => <Glow key={i} i={i} spot={s} stage={stage} packs={packs} width={width} height={height} />)}
      <Group transform={drape}>
        <Image image={cloth} x={0} y={0} width={900} height={900} opacity={0.075} fit="fill" />
      </Group>
    </Group>
  );
}

function Glow({ i, spot, stage, packs, width, height }: { i: number; spot: readonly [number, number, number]; stage: Stage; packs: PackInfo[]; width: number; height: number }) {
  const at = packs.map((_, k) => k), from = packs.map((p) => PACK[p.colour].glow[i]!), clear = from.map((c) => `${c}00`);
  const r = spot[2] * width;
  const colors = useDerivedValue(() => [interpolateColors(stage.pick.value, at, from), interpolateColors(stage.pick.value, at, clear)]);
  const place = useDerivedValue(() => {
    const wave = stage.clock.value / 4500 + i * 2, { x, y } = stage.tilt.value;
    // The table lights up for a moment when the pack bursts.
    const flash = stage.t.value > 0 ? Math.exp(-stage.t.value * 3.2) * 0.35 : stage.tear.value * 0.08;
    return [{ translateX: spot[0] * width + Math.sin(wave) * 16 + x * 22 }, { translateY: spot[1] * height + Math.cos(wave * 0.8) * 14 + y * 22 }, { scale: 1 + flash }];
  });
  return (
    <Group transform={place}>
      <Circle cx={0} cy={0} r={r}><RadialGradient c={vec(0, 0)} r={r} colors={colors} /></Circle>
    </Group>
  );
}

/** A warm wash over everything at the moment the pack bursts. */
export function Flash({ t, x, y, size }: { t: SharedValue<number>; x: number; y: number; size: Size }) {
  const opacity = useDerivedValue(() => (t.value <= 0 ? 0 : Math.min(1, t.value * 14) * Math.exp(-t.value * 6) * 0.95));
  return (
    <Fill opacity={opacity}>
      <RadialGradient c={vec(x, y)} r={size.width * 1.1} colors={['rgba(255,240,205,0.95)', 'rgba(255,205,120,0.4)', 'rgba(255,190,90,0)']} positions={[0, 0.32, 1]} />
    </Fill>
  );
}
