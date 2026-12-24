import { Atlas, Group, rect, Rect, Shader, useRSXformBuffer, type SkImage } from '@shopify/react-native-skia';
import { useDerivedValue } from 'react-native-reanimated';
import { CUT, PACK_H, PACK_W } from './art';
import { lightFx } from './shaders';
import { lifted, type Size, type Stage } from './stage';

const BURST = 84, TRAIL = 26, ALL = BURST + TRAIL;
/** The same "random" every time, so nothing has to be made up while it runs. */
const rnd = (n: number) => { const v = Math.sin(n * 91.7 + 13.1) * 43758.5; return v - Math.floor(v); };
const seeds = Array.from({ length: ALL }, (_, i) => ({ a: rnd(i), b: rnd(i + 500), c: rnd(i + 1000), d: rnd(i + 1500) }));
/** The picture holds three dots side by side: white, cream and gold. */
const sprites = seeds.map((_, i) => rect((i % 3) * 32, 0, 32, 32));

/** Sparks fly from the tear while you rip, and burst out when it opens. */
export function Sparks({ dot, stage, size }: { dot: SkImage; stage: Stage; size: Size }) {
  const up = lifted(size), mouth = up.y - (PACK_H / 2 - CUT) * up.scale, left = up.x - (PACK_W / 2) * up.scale, wide = PACK_W * up.scale;
  const transforms = useRSXformBuffer(ALL, (val, i) => {
    'worklet';
    const s = seeds[i]!, t = stage.t.value;
    let x = -100, y = -100, r = 0;
    if (i < BURST) {
      const life = 0.6 + s.c * 0.75;
      if (t > 0 && t < life) {
        const angle = -Math.PI / 2 + (s.a - 0.5) * 2.5, speed = 260 + s.b * s.b * 1050, gone = (1 - Math.exp(-2.6 * t)) / 2.6, k = 1 - t / life;
        x = left + wide * (0.12 + 0.76 * s.d) + Math.cos(angle) * speed * gone;
        y = mouth + Math.sin(angle) * speed * gone + 330 * t * t;
        r = (0.1 + s.c * 0.26) * Math.min(1, k * 1.6);
      }
    } else if (stage.tear.value > 0.02 && t < 0) {
      const age = (stage.clock.value / 1000 + s.a) % 0.46, f = stage.side.value > 0 ? stage.tear.value : 1 - stage.tear.value;
      x = left + wide * f + (s.b - 0.5) * 250 * age - stage.side.value * 70 * age;
      y = mouth - (80 + s.c * 240) * age + 620 * age * age;
      r = (0.06 + s.d * 0.15) * (1 - age / 0.46);
    }
    val.set(r, 0, x - 16 * r, y - 16 * r);
  });
  return <Group blendMode="plus"><Atlas image={dot} sprites={sprites} transforms={transforms} /></Group>;
}

/** The light that spills out of the opening, growing with the tear. */
export function Light({ stage, size }: { stage: Stage; size: Size }) {
  const up = lifted(size), mouth = up.y - (PACK_H / 2 - CUT) * up.scale, left = up.x - (PACK_W / 2) * up.scale, wide = PACK_W * up.scale;
  const area = rect(0, mouth - 300, size.width, 380);
  const look = useDerivedValue(() => {
    const f = stage.tear.value * wide, ltr = stage.side.value > 0, t = stage.t.value;
    return { from: [ltr ? left + 4 : left + wide - 4, mouth], to: [ltr ? left + Math.max(5, f) : left + wide - Math.max(5, f), mouth], time: stage.clock.value / 1000, power: t < 0 ? Math.min(1, stage.tear.value * 1.5) : 1.4 * Math.exp(-t * 9) };
  });
  const clip = useDerivedValue(() => (stage.tear.value > 0 && stage.t.value < 0.6 ? area : rect(0, 0, 0, 0)));
  return (
    <Group clip={clip}>
      <Rect rect={area} blendMode="plus"><Shader source={lightFx} uniforms={look} /></Rect>
    </Group>
  );
}
