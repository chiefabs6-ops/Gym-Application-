import { Group, Image, ImageShader, rect, Rect, Shader, type SkImage } from '@shopify/react-native-skia';
import { useDerivedValue } from 'react-native-reanimated';
import { CARD_H, CARD_W } from './art';
import type { Box } from './layout';
import { cardFx } from './shaders';
import { lifted, type Size, type Stage } from './stage';
import { cardPose, clamp, mix, smooth } from './timeline';
import type { Tier } from './theme';

const WHOLE = rect(0, 0, CARD_W, CARD_H);
const SHINE: Record<Tier, [number, number, number]> = { bronze: [0.95, 0.62, 0.36], silver: [0.86, 0.9, 1], gold: [1, 0.8, 0.36] };

/** One card: rises out of the pack, is dealt, turns over, and at the end flies to the workout or the tray. */
export function Card({ i, n, face, back, shadow, to, end, tier, stage, size, rich }: {
  i: number; n: number; face: SkImage | null; back: SkImage; shadow: SkImage; to: Box; end: { landed: Box; tray: Box }; tier: Tier; stage: Stage; size: Size; rich: boolean;
}) {
  const up = lifted(size), pack = { x: up.x, y: up.y, w: 232 * up.scale };
  const pose = useDerivedValue(() => {
    const p = cardPose(i, n, Math.max(0, stage.t.value), pack, to, face !== null), k = stage.take.value;
    if (k <= 0) {
      const peek = stage.t.value < 0 ? stage.tear.value * -12 : -12 * clamp(1 - stage.t.value * 4);
      return { ...p, y: p.y + peek, w: to.w * p.scale, gone: 0 };
    }
    const mine = stage.chosen.value === i, goal = mine ? end.landed : end.tray, e = mine ? k : smooth(Math.min(1, k * 1.25));
    return { x: mix(p.x, goal.x + goal.w / 2, e), y: mix(p.y, goal.y + goal.h / 2, e) - Math.sin(Math.PI * clamp(e)) * (mine ? 34 : 0), turn: Math.sin(Math.PI * clamp(e)) * (mine ? -0.09 : 0.05), flip: p.flip, lift: mine ? Math.sin(Math.PI * clamp(e)) * 1.6 : 0, scale: 1, w: mix(to.w, goal.w, e), gone: 0 };
  });
  const place = useDerivedValue(() => {
    const p = pose.value, s = p.w / CARD_W, tl = stage.tilt.value, half = p.flip > 0.5 ? p.flip - 1 : p.flip;
    return [
      { translateX: p.x }, { translateY: p.y }, { perspective: 700 },
      { rotateY: half * Math.PI + tl.x * 0.2 }, { rotateX: -tl.y * 0.16 }, { rotateZ: p.turn },
      { scale: s * (1 + p.lift * 0.03) }, { translateX: -CARD_W / 2 }, { translateY: -CARD_H / 2 },
    ];
  });
  const under = useDerivedValue(() => {
    const p = pose.value, s = p.w / CARD_W, thin = Math.max(0.12, Math.abs(Math.cos(p.flip * Math.PI)));
    return [{ translateX: p.x + stage.tilt.value.x * -6 }, { translateY: p.y + 5 + p.lift * 9 }, { rotateZ: p.turn }, { scaleX: s * thin }, { scaleY: s }, { translateX: -CARD_W / 2 - 40 }, { translateY: -CARD_H / 2 - 40 }];
  });
  const hidden = useDerivedValue(() => stage.tear.value <= 0);
  const dim = useDerivedValue(() => (hidden.value ? 0 : stage.t.value < 0 ? 0.3 : 0.85 - Math.min(0.35, pose.value.lift * 0.2)));
  const look = useDerivedValue(() => {
    const p = pose.value, turning = Math.sin(p.flip * Math.PI);
    return {
      side: p.flip > 0.5 ? 1 : 0, alpha: hidden.value ? 0 : 1,
      tilt: [stage.tilt.value.x + (p.flip - 1) * 1.5 * (p.flip > 0 ? 1 : 0) + (i % 3 - 1) * 0.12 + Math.sin(stage.clock.value / 2600 + i) * 0.1, stage.tilt.value.y + p.turn],
      foil: rich ? (tier === 'gold' ? 1 : 0.16) : 0, shine: rich ? 0.9 + turning * 0.5 : 0.25, metal: SHINE[tier],
    };
  });
  return (
    <Group>
      <Group transform={under}><Image image={shadow} x={0} y={0} width={CARD_W + 80} height={CARD_H + 80} fit="fill" opacity={dim} /></Group>
      <Group transform={place}>
        <Rect rect={WHOLE}>
          <Shader source={cardFx} uniforms={look}>
            <ImageShader image={face ?? back} rect={WHOLE} fit="fill" />
            <ImageShader image={back} rect={WHOLE} fit="fill" />
          </Shader>
        </Rect>
      </Group>
    </Group>
  );
}
