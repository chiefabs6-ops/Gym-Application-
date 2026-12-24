import { Group, ImageShader, LinearGradient, Path, rect, Rect, Shader, vec, Vertices, type SkImage, type SkPoint } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { CUT, PACK_H, PACK_W, STRIP, type PackArt } from './art';
import { wrapperFx } from './shaders';
import { lifted, onTable, type Size, type Stage } from './stage';
import { curl, mix, smooth } from './timeline';

const WHOLE = rect(0, 0, PACK_W, PACK_H);
const TOP = rect(0, 0, PACK_W, STRIP);
const COLS = 26, RADIUS = 66, BEND = 1.28;
const triangles = Array.from({ length: COLS - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat();

/** Place, lean and size of a pack; the drawing itself is 232 by 332. */
export function usePackPlace(i: number, stage: Stage, size: Size) {
  const table = onTable(size), up = lifted(size);
  return useDerivedValue(() => {
    const rel = i - stage.pick.value, k = stage.lift.value, own = Math.abs(rel) < 0.5 ? 1 : 0, tl = stage.tilt.value;
    const fall = stage.t.value > 0.03 ? stage.t.value - 0.03 : 0;
    // Tearing pulls the pack a little to the side of the finger.
    const pull = stage.tear.value > 0 && stage.t.value < 0 ? stage.tear.value * stage.side.value * own : 0;
    const x = own ? mix(table.x + rel * 214, up.x, k) + pull * 6 : table.x + rel * (214 + 150 * k);
    const y = (own ? mix(table.y, up.y, k) : table.y) + own * fall * fall * 2700 - own * Math.sin(Math.min(1, fall * 9) * Math.PI) * 10;
    const s = own ? mix(1 - Math.abs(rel) * 0.16, up.scale, k) : 1 - Math.min(1, Math.abs(rel)) * 0.16;
    return [
      { translateX: x }, { translateY: y }, { perspective: 900 },
      { rotateY: -rel * 0.42 * (1 - k * own) + tl.x * (0.16 + 0.2 * k * own) + pull * 0.05 },
      { rotateX: -tl.y * (0.1 + 0.16 * k * own) }, { rotateZ: pull * 0.022 + fall * 0.5 * stage.side.value * own },
      { scale: s }, { translateX: -PACK_W / 2 }, { translateY: -PACK_H / 2 },
    ];
  });
}

function useLook(i: number, stage: Stage, rich: boolean) {
  return useDerivedValue(() => {
    const away = Math.min(1, Math.abs(i - stage.pick.value));
    return { tilt: [stage.tilt.value.x + (i - stage.pick.value) * 0.5 + Math.sin(stage.clock.value / 1900) * 0.12, stage.tilt.value.y], shine: rich ? 1 : 0.35, dark: away * 0.5 + stage.lift.value * away * 0.5 };
  });
}

/** A closed pack lying on the table. */
export function ClosedPack({ i, art, crease, stage, size, rich }: { i: number; art: PackArt; crease: SkImage; stage: Stage; size: Size; rich: boolean }) {
  const place = usePackPlace(i, stage, size), look = useLook(i, stage, rich);
  // Once it is being torn, OpenPack draws this one.
  const clip = useDerivedValue(() => {
    const mine = Math.abs(i - stage.pick.value) < 0.5;
    return rect(0, 0, mine && stage.tear.value > 0 ? 0 : PACK_W, PACK_H);
  });
  return (
    <Group transform={place} clip={clip}>
      <Rect rect={WHOLE}><Shader source={wrapperFx} uniforms={look}><ImageShader image={art.full} rect={WHOLE} fit="fill" /><ImageShader image={crease} rect={WHOLE} fit="fill" /></Shader></Rect>
    </Group>
  );
}

/** Behind the cards: the dark inside of the wrapper, seen through the tear. */
export function PackInside({ i, art, stage, size }: { i: number; art: PackArt; stage: Stage; size: Size }) {
  const place = usePackPlace(i, stage, size);
  const clip = useTornPart(stage);
  return (
    <Group transform={place} clip={clip}>
      <Path path={art.inside}><LinearGradient start={vec(0, CUT - 5)} end={vec(0, CUT + 60)} colors={['#8C8A86', '#2A2826', '#0D0C0C']} /></Path>
    </Group>
  );
}

/** The part of the pack the tear has passed. */
function useTornPart(stage: Stage) {
  return useDerivedValue(() => {
    const f = stage.tear.value * PACK_W;
    return stage.side.value > 0 ? rect(0, -40, f, PACK_H + 80) : rect(PACK_W - f, -40, f, PACK_H + 80);
  });
}

/** In front of the cards: the torn wrapper, and the strip that peels off under your finger. */
export function OpenPack({ i, art, crease, stage, size, rich }: { i: number; art: PackArt; crease: SkImage; stage: Stage; size: Size; rich: boolean }) {
  const place = usePackPlace(i, stage, size), look = useLook(i, stage, rich), torn = useTornPart(stage);
  const whole = useDerivedValue(() => {
    const f = stage.tear.value * PACK_W;
    if (stage.tear.value <= 0) return rect(0, 0, 0, 0);
    return stage.side.value > 0 ? rect(f, -40, PACK_W - f, PACK_H + 80) : rect(0, -40, PACK_W - f, PACK_H + 80);
  });
  return (
    <Group transform={place}>
      <Group clip={torn}><Rect rect={WHOLE}><Shader source={wrapperFx} uniforms={look}><ImageShader image={art.body} rect={WHOLE} fit="fill" /><ImageShader image={crease} rect={WHOLE} fit="fill" /></Shader></Rect></Group>
      <Group clip={whole}><Rect rect={WHOLE}><Shader source={wrapperFx} uniforms={look}><ImageShader image={art.full} rect={WHOLE} fit="fill" /><ImageShader image={crease} rect={WHOLE} fit="fill" /></Shader></Rect></Group>
      <Strip art={art} crease={crease} stage={stage} look={look} rich={rich} />
    </Group>
  );
}

function Strip({ art, crease, stage, look, rich }: { art: PackArt; crease: SkImage; stage: Stage; look: SharedValue<{ tilt: number[]; shine: number; dark: number }>; rich: boolean }) {
  // Two points per column: the torn edge and the top edge. Behind the tear the paper bends up and back.
  const points = useDerivedValue(() => {
    const f = stage.tear.value * PACK_W, dir = stage.side.value, bend = rich ? BEND : 0.0001, out: SkPoint[] = [];
    for (let k = 0; k < COLS; k++) {
      const c = curl((f * k) / (COLS - 1), RADIUS, bend), sin = Math.sin(c.angle), cos = Math.cos(c.angle), x = f - c.x, y = STRIP + c.y;
      out.push({ x: dir > 0 ? x : PACK_W - x, y }, { x: dir > 0 ? x + STRIP * sin : PACK_W - x - STRIP * sin, y: y - STRIP * cos });
    }
    return out;
  });
  const paper = useDerivedValue(() => {
    const f = stage.tear.value * PACK_W, out: SkPoint[] = [];
    for (let k = 0; k < COLS; k++) {
      const x = f - (f * k) / (COLS - 1), at = stage.side.value > 0 ? x : PACK_W - x;
      out.push({ x: at, y: STRIP }, { x: at, y: 0 });
    }
    return out;
  });
  const off = useDerivedValue(() => {
    const k = stage.strip.value, dir = stage.side.value;
    return [{ translateX: dir * 250 * k + PACK_W / 2 }, { translateY: -330 * k + 420 * k * k }, { rotateZ: dir * 2.1 * k }, { translateX: -PACK_W / 2 }];
  });
  const fade = useDerivedValue(() => ({ ...look.value, dark: look.value.dark + smooth((stage.strip.value - 0.55) / 0.45) }));
  const shown = useDerivedValue(() => (stage.strip.value > 0.98 || stage.tear.value <= 0.002 ? 0 : 1));
  const clip = useDerivedValue(() => (shown.value ? rect(-900, -900, 2200, 2200) : rect(0, 0, 0, 0)));
  return (
    <Group transform={off} clip={clip}>
      <Vertices vertices={points} textures={paper} indices={triangles} mode="triangles">
        <Shader source={wrapperFx} uniforms={fade}><ImageShader image={art.strip} rect={TOP} fit="fill" /><ImageShader image={crease} rect={WHOLE} fit="fill" /></Shader>
      </Vertices>
    </Group>
  );
}
