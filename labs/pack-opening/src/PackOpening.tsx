import { Canvas, Fill, Group, Image, type SkImage } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming, type FrameInfo,
} from 'react-native-reanimated';
import { cardBack, cardFace, cardShadow, cloth as drawCloth, creases, packArt, sparkDots, type Fonts } from './art';
import { Card } from './Card';
import { Fade } from './Fade';
import { buzz, checkSilent, play } from './feel';
import { dealt as deal, landed, tray, type Box } from './layout';
import { ClosedPack, OpenPack, PackInside } from './Pack';
import type { PackInfo } from './sample';
import { Light, Sparks } from './Sparks';
import { lifted, onTable, type Size, type Stage } from './stage';
import { Flash, Table } from './Table';
import { GREEN, GROUND, INK, PAPER, SOFT, type Tier } from './theme';
import { AUTO_TEAR, beats, clamp, LIFT, REVEAL, tearCounts, tearFrom } from './timeline';
import { AT, next, type Event, type Phase } from './steps';
import { TiltReader } from './useTilt';

const SPREAD = 214;

export interface Frames { gaps: number[] }
export interface PackOpeningProps {
  packs: PackInfo[];
  pictures: Partial<Record<string, SkImage>>;
  fonts: Fonts;
  size: Size;
  /** Foil, light, sparks and the bending strip; off = what Gym Log could do without a new library. */
  rich: boolean;
  tiltOn: boolean;
  /** Off: the pack opens by itself as soon as it is picked. */
  byHand: boolean;
  /** No movement, the same as Android's "Remove animations". */
  still: boolean;
  /** Smoothness of the last opening, one number per frame. */
  onFrames?: (f: Frames) => void;
  /** A card was chosen: the workout can start. */
  onStart?: (pack: number, card: number) => void;
  /** What comes up around the chosen card once it has landed in `home`. */
  after: (pack: PackInfo, card: number, home: Box) => React.ReactNode;
  /** Shown under the packs while nothing is open. */
  children?: React.ReactNode;
}

export function PackOpening({ packs, pictures, fonts, size, rich, tiltOn, byHand, still, onFrames, onStart, after, children }: PackOpeningProps) {
  const [phase, setPhaseState] = useState<Phase>('warm');
  const [picked, setIndex] = useState(0);
  const index = Math.min(picked, packs.length - 1);
  const [first, setFirst] = useState(0);
  const calm = useReducedMotion() || still;
  const pack = packs[index]!, count = pack.cards.length, n = count + 1;

  /* ───────────── moving numbers ───────────── */
  const step = useSharedValue(AT.warm), pick = useSharedValue(0), lift = useSharedValue(0), tear = useSharedValue(0), side = useSharedValue(1);
  const strip = useSharedValue(0), t = useSharedValue(-1), take = useSharedValue(0), chosen = useSharedValue(0), clock = useSharedValue(0);
  const tilt = useSharedValue({ x: 0, y: 0 }), veil = useSharedValue(1), quiet = useSharedValue(false), from = useSharedValue(0), notch = useSharedValue(0);
  const stage: Stage = useMemo(() => ({ pick, lift, tear, side, strip, t, take, chosen, tilt, clock }), [pick, lift, tear, side, strip, t, take, chosen, tilt, clock]);
  /** The one place where the step changes. False: it can't happen now, and nothing was changed. */
  const now = useRef<Phase>('warm'), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const move = useCallback((event: Event) => {
    const to = next(now.current, event);
    if (!to) return false;
    now.current = to;
    step.value = AT[to];
    setPhaseState(to);
    return true;
  }, [step]);
  useEffect(() => () => clearTimeout(timer.current), []);

  /* ───────────── pictures, drawn once ───────────── */
  const shared = useMemo(() => ({ back: cardBack(), shadow: cardShadow(), dots: sparkDots(), cloth: drawCloth(), crease: creases() }), []);
  const arts = useMemo(() => packs.map((p) => packArt(p, p.cards.length, fonts, pictures[`pack-${p.title.toLowerCase()}`] ?? null)), [packs, fonts, pictures]);
  const faces = useMemo(() => packs.map((p) => p.cards.map((c) => cardFace(c, fonts, pictures[c.file] ?? null))), [packs, fonts, pictures]);
  const area = { width: size.width, top: size.top + 92, bottom: size.height - size.bottom - 104 };
  const slots = useMemo(() => deal(n, area), [n, area.width, area.top, area.bottom]);
  const home = landed(size.top + 66);

  /* ───────────── clock and smoothness ───────────── */
  const gaps = useSharedValue<number[]>([]), measuring = useSharedValue(false);
  // Kept the same between renders: a new function would start counting again, and the table would jump.
  const everyFrame = useCallback((f: FrameInfo) => {
    'worklet';
    const gap = f.timeSincePreviousFrame;
    if (gap === null) return;
    clock.value += Math.min(gap, 100);
    if (measuring.value) gaps.modify((list) => { 'worklet'; list.push(gap); return list; }, false);
  }, [clock, gaps, measuring]);
  const frame = useFrameCallback(everyFrame);
  useEffect(() => frame.setActive(phase !== 'workout' && !calm), [frame, phase, calm]);
  const report = useCallback((list: number[]) => onFrames?.({ gaps: list }), [onFrames]);

  /* The first drawing of anything is slow (pictures go to the graphics chip), so it all happens once behind a cover. */
  useEffect(() => {
    if (!move('warm')) return; // a pack is open: leave it alone, the new pictures are ready for the next one
    let alive = true;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      veil.value = 1;
      quiet.value = true; // no sounds or buzzes for this one
      for (const [T, k] of [[-1, 0.5], [0.12, 1], [1.3, 1]] as const) { lift.value = 1; tear.value = k; strip.value = T > 0 ? 0.4 : 0; t.value = T; await wait(70); if (!alive) return; }
      lift.value = 0; tear.value = 0; strip.value = 0; t.value = -1;
      await wait(60);
      if (!alive) return;
      quiet.value = false;
      veil.value = withTiming(0, { duration: 260 });
      move('ready');
    })();
    return () => { alive = false; };
  }, [arts, faces, rich, lift, move, quiet, strip, t, tear, veil]);

  /* ───────────── steps ───────────── */
  const putDown = useCallback(() => {
    for (const v of [tear, strip, t, take, lift]) cancelAnimation(v);
    tear.value = 0; strip.value = 0; t.value = -1; take.value = 0; lift.value = 0; measuring.value = false;
  }, [lift, measuring, strip, t, take, tear]);
  const onDealt = useCallback(() => { move('dealt'); }, [move]);
  const onOpen = useCallback(() => {
    if (move('tear')) { play('rip'); buzz('hard'); return; }
    // Closed in the same instant: the tear must not go on without a pack.
    step.value = AT[now.current];
    if (now.current === 'table') putDown();
  }, [move, putDown, step]);

  /** The strip is off: everything after this is one run of time. */
  const reveal = useCallback(() => {
    'worklet';
    strip.value = withTiming(1, { duration: 620, easing: Easing.out(Easing.quad) });
    t.value = 0;
    t.value = withTiming(REVEAL, { duration: REVEAL * 1000, easing: Easing.linear }, (done) => {
      if (!done) return;
      measuring.value = false;
      runOnJS(report)(gaps.value.slice());
      runOnJS(onDealt)();
    });
  }, [strip, t, measuring, gaps, report, onDealt]);

  const finishTear = useCallback((ms: number) => {
    'worklet';
    step.value = AT.open;
    runOnJS(onOpen)();
    tear.value = withTiming(1, { duration: ms, easing: Easing.linear }, (done) => { if (done) reveal(); });
  }, [step, tear, reveal, onOpen]);

  const tearForMe = useCallback(() => {
    clearTimeout(timer.current);
    if (!move('tear')) return;
    side.value = 1;
    play('rip', 0.85);
    tear.value = withTiming(1, { duration: AUTO_TEAR * 1000, easing: Easing.inOut(Easing.quad) }, (done) => { if (done) reveal(); });
  }, [move, side, tear, reveal]);

  const open = useCallback(() => {
    if (!move(calm ? 'lay' : 'lift')) return;
    checkSilent();
    buzz('mid');
    pick.value = withSpring(index, { damping: 22, stiffness: 240 });
    if (calm) { quiet.value = true; tear.value = 1; strip.value = 1; t.value = REVEAL; lift.value = 1; return; }
    quiet.value = false; gaps.value = []; measuring.value = true; notch.value = 0;
    lift.value = withSpring(1, { damping: 15, stiffness: 170, mass: 0.8 });
    if (!byHand) timer.current = setTimeout(tearForMe, LIFT * 1000);
  }, [byHand, calm, gaps, index, lift, measuring, move, notch, pick, quiet, strip, t, tear, tearForMe]);

  /** A tap at any moment: straight to the dealt cards. */
  const skip = useCallback(() => {
    if (now.current !== 'open') return;
    quiet.value = true; measuring.value = false;
    cancelAnimation(tear); cancelAnimation(t); cancelAnimation(strip);
    tear.value = withTiming(1, { duration: 60 }); strip.value = withTiming(1, { duration: 200 });
    if (t.value < 0) t.value = 0;
    t.value = withTiming(REVEAL, { duration: 230, easing: Easing.out(Easing.quad) }, (done) => { if (done) runOnJS(onDealt)(); });
    play('deal'); buzz('mid');
  }, [measuring, onDealt, quiet, strip, t, tear]);

  const start = useCallback((i: number) => {
    if (!move('start')) return;
    quiet.value = true; measuring.value = false; chosen.value = i;
    cancelAnimation(tear); cancelAnimation(t);
    tear.value = 1; strip.value = 1;
    const wait = t.value < REVEAL ? 130 : 0;
    t.value = withTiming(REVEAL, { duration: wait });
    take.value = calm ? 1 : withDelay(wait, withSpring(1, { damping: 19, stiffness: 150 }));
    setFirst(i);
    play('land'); buzz('hard');
    onStart?.(index, i);
  }, [calm, chosen, index, measuring, move, onStart, quiet, strip, t, take, tear]);

  const onClosed = useCallback(() => { quiet.value = false; move('closed'); }, [move, quiet]);
  /** Puts everything back. */
  const close = useCallback(() => {
    const was = now.current;
    clearTimeout(timer.current);
    if (!move('close')) return;
    buzz('soft');
    measuring.value = false;
    // Whatever was still running stops here, and with it its sounds.
    quiet.value = true;
    cancelAnimation(tear); cancelAnimation(t);
    if (was === 'lifted') {
      tear.value = withTiming(0, { duration: 120 });
      lift.value = withSpring(0, { damping: 20, stiffness: 190 });
      return;
    }
    veil.value = withSequence(
      withTiming(1, { duration: 140 }, () => { runOnJS(putDown)(); }),
      withDelay(50, withTiming(0, { duration: 220 }, () => { runOnJS(onClosed)(); })),
    );
  }, [lift, measuring, move, onClosed, putDown, quiet, t, tear, veil]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (now.current === 'table' || now.current === 'warm') return false;
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  /* ───────────── sound and buzz, on time ───────────── */
  const list = useMemo(() => beats(count), [count]);
  const feel = useCallback((kind: 'burst' | 'deal' | 'flip', i: number) => {
    if (kind === 'burst') { play('burst'); buzz('hard'); }
    else if (kind === 'deal') { play('deal', 0.7); buzz('fine'); }
    else { play('flip', 0.55 + (i % 3) * 0.1); buzz('tick'); }
  }, []);
  useAnimatedReaction(() => t.value, (now, was) => {
    // A big jump means the app was away for a while: nobody wants all the missed sounds at once.
    if (was === null || now <= was || now - was > 0.25 || quiet.value) return;
    for (const b of list) if (b.t > was && b.t <= now) runOnJS(feel)(b.kind, b.i);
  }, [list]);
  const rip = useCallback((k: number, hand: boolean) => { if (hand) play('crackle', 0.35 + k * 0.6); buzz(k > 0.66 ? 'soft' : k > 0.33 ? 'tick' : 'fine'); }, []);
  useAnimatedReaction(() => tear.value, (now, was) => {
    if (was === null || quiet.value || t.value >= 0) return;
    const at = Math.floor(now * 20);
    if (at > notch.value) runOnJS(rip)(now, step.value === AT.lifted);
    notch.value = at;
  });
  const settle = useCallback((i: number) => { setIndex(i); buzz('tick'); }, []);
  useAnimatedReaction(() => clamp(Math.round(pick.value), 0, packs.length - 1), (now, was) => { if (was !== null && now !== was) runOnJS(settle)(now); }, [packs.length]);

  /* ───────────── fingers ───────────── */
  const last = packs.length - 1, wide = 232 * lifted(size).scale;
  const pan = Gesture.Pan().activeOffsetX([-8, 8]).failOffsetY([-60, 60])
    .onStart(() => { from.value = pick.value; if (step.value === AT.lifted) cancelAnimation(tear); })
    .onUpdate((e) => {
      if (step.value === AT.table) {
        const to = from.value - e.translationX / SPREAD;
        pick.value = to < 0 ? to * 0.3 : to > last ? last + (to - last) * 0.3 : to;
      } else if (step.value === AT.lifted) {
        // The side is known once the finger has really moved; at the start the distance is still zero.
        if (Math.abs(e.translationX) > 1 && tear.value < 0.02) side.value = e.translationX > 0 ? 1 : -1;
        tear.value = e.translationX * side.value > 0 ? tearFrom(e.translationX, wide) : 0;
        if (tear.value >= 0.985) finishTear(30);
      }
    })
    .onEnd((e, whole) => {
      if (step.value === AT.table) {
        // One pack per swipe, however hard you flick.
        const at = Math.round(from.value), to = clamp(clamp(Math.round(pick.value - e.velocityX * 0.0007), at - 1, at + 1), 0, last);
        pick.value = withSpring(to, { damping: 20, stiffness: 190, velocity: -e.velocityX / SPREAD });
      }
      else if (step.value === AT.lifted) {
        // Android can take the finger away, for its own Back swipe: that is not a tear.
        if (whole && tearCounts(tear.value, e.velocityX * side.value)) finishTear(Math.max(60, (1 - tear.value) * 240));
        else tear.value = withSpring(0, { damping: 18, stiffness: 220, overshootClamping: true });
      }
    });
  const mid = onTable(size);
  const onTap = useCallback((x: number, y: number) => {
    if (now.current === 'table') {
      if (Math.abs(y - mid.y) > 175) return;
      const rel = Math.round((x - mid.x) / 190);
      if (rel === 0) open();
      else if (packs[index + rel]) pick.value = withSpring(index + rel, { damping: 20, stiffness: 190 });
    } else if (now.current === 'lifted') tearForMe();
    else skip();
  }, [index, mid.x, mid.y, open, packs, pick, skip, tearForMe]);
  const tap = Gesture.Tap().maxDistance(12).onEnd((e) => runOnJS(onTap)(e.x, e.y));

  const cover = useAnimatedStyle(() => ({ opacity: 1 - veil.value }));
  const busy = phase === 'open' || phase === 'dealt', resting = phase === 'table' || phase === 'closing' || phase === 'warm';
  const choose = useCallback((to: number) => { 
    if (now.current !== 'table' || !packs[to]) return;
    pick.value = withSpring(to, { damping: 20, stiffness: 190 });
    AccessibilityInfo.announceForAccessibility(packs[to].name); // the drawing can't say it itself
  }, [packs, pick]);
  // A shorter list must not leave the middle of the table empty.
  useEffect(() => { if (pick.value > packs.length - 1) pick.value = Math.max(0, packs.length - 1); }, [packs.length, pick]);
  // No sensor while the app is in the background either.
  const [here, setHere] = useState(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (now) => setHere(now === 'active'));
    return () => sub.remove();
  }, []);
  const live = tiltOn && here && phase !== 'workout' && !calm;
  useEffect(() => { if (!live) tilt.value = withTiming({ x: 0, y: 0 }, { duration: 200 }); }, [live, tilt]);

  return (
    <View style={StyleSheet.absoluteFill}>
      {live && <TiltReader out={tilt} />}
      <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
        <View style={StyleSheet.absoluteFill}>
          <Canvas style={StyleSheet.absoluteFill} opaque>
            <Table stage={stage} packs={packs} size={size} cloth={shared.cloth} />
            {packs.map((p, i) => <ClosedPack key={`${i}-${p.name}`} i={i} art={arts[i]!} crease={shared.crease} stage={stage} size={size} rich={rich} />)}
            <PackInside i={index} art={arts[index]!} stage={stage} size={size} />
            {/* The last card out is at the bottom, so the first one lies on top. */}
            {[...slots].map((_, k) => n - 1 - k).map((i) => (
              <Card key={`${index}-${i}`} i={i} n={n} face={faces[index]![i] ?? null} back={shared.back} shadow={shared.shadow} to={slots[i]!} tier={pack.cards[i]?.tier ?? ('silver' satisfies Tier)}
                end={{ landed: home, tray: tray(i, n, size.width, home.y) }} stage={stage} size={size} rich={rich} />
            ))}
            {rich && <Light stage={stage} size={size} />}
            <OpenPack i={index} art={arts[index]!} crease={shared.crease} stage={stage} size={size} rich={rich} />
            {rich && <Sparks dot={shared.dots} stage={stage} size={size} />}
            {rich && <Flash t={t} x={lifted(size).x} y={lifted(size).y - 120} size={size} />}
            <Ready images={[...faces[index]!, arts[index]!.body, arts[index]!.strip, shared.back, shared.shadow]} />
            <Fill color={GROUND} opacity={veil} />
          </Canvas>
        </View>
      </GestureDetector>

      <Animated.View style={[StyleSheet.absoluteFill, cover]} pointerEvents={phase === 'warm' || phase === 'closing' ? 'none' : 'box-none'}>
        <Fade show={resting} style={StyleSheet.absoluteFill}>
            <View style={[styles.head, { top: size.top + 14 }]} pointerEvents="none"><Text style={styles.title} accessibilityRole="header">Pack Test</Text></View>
            <View style={{ position: 'absolute', left: 20, right: 20, top: mid.y + 172 }} pointerEvents="box-none">
              {/* TalkBack can't swipe the drawing, so it changes the pack here, by swiping up or down. */}
              <View pointerEvents="none" accessible accessibilityRole="adjustable" accessibilityLabel={`Pack ${index + 1} of ${packs.length}: ${pack.name}, ${pack.mins}. ${pack.cards.map((c) => c.name).join(', ')}`}
                accessibilityActions={[{ name: 'increment', label: 'Next pack' }, { name: 'decrement', label: 'Previous pack' }]} onAccessibilityAction={(e) => choose(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}>
                <Text style={[styles.body, styles.strong, styles.middle]}>{pack.name}, {pack.mins}</Text>
                <Text style={[styles.body, styles.middle, { marginTop: 3, minHeight: 44 }]} numberOfLines={2}>{pack.cards.map((c) => c.name).join(', ')}</Text>
              </View>
              <Green label={`Start ${pack.name}`} onPress={open} style={{ marginTop: 12 }} />
            </View>
            {children}
        </Fade>
        <Fade show={phase === 'lifted' && byHand} delay={320} style={{ position: 'absolute', left: 20, right: 20, bottom: size.bottom + 34 }}>
            <Text style={[styles.body, styles.strong, styles.middle, { fontSize: 20 }]} pointerEvents="none">Swipe across to tear it open</Text>
            <Pressable onPress={tearForMe} accessibilityRole="button" style={styles.link}><Text style={[styles.body, { color: SOFT }]}>Open it for me</Text></Pressable>
        </Fade>
        <Fade show={busy} delay={calm ? 0 : 620} style={StyleSheet.absoluteFill}>
            <View style={[styles.head, { top: size.top + 14 }]} pointerEvents="none"><Text style={styles.title} accessibilityRole="header">{pack.name}</Text><Text style={styles.body}>Tap a card to start with that one</Text></View>
            <Green label={`Start with ${pack.cards[0]!.name}`} onPress={() => start(0)} style={{ position: 'absolute', left: 20, right: 20, bottom: size.bottom + 24 }} />
        </Fade>
        <Fade show={phase === 'dealt'} style={StyleSheet.absoluteFill}>
          {slots.map((b, i) => <Spot key={i} box={b} name={pack.cards[i]?.name} plan={pack.cards[i]?.plan} onPress={() => start(i)} />)}
        </Fade>
        <Fade show={phase === 'workout'} delay={170} style={StyleSheet.absoluteFill}>{after(pack, first, home)}</Fade>
        <Fade show={!resting} style={{ position: 'absolute', right: 10, top: size.top + 10 }}>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Put the cards back" style={styles.x}><View style={[styles.bar, { transform: [{ rotate: '45deg' }] }]} /><View style={[styles.bar, { transform: [{ rotate: '-45deg' }] }]} /></Pressable>
        </Fade>
      </Animated.View>
    </View>
  );
}

/** Keeps the pictures of the pack in the middle on the graphics chip, so the first frame of the tear isn't late. */
function Ready({ images }: { images: SkImage[] }) {
  return <Group opacity={0.01}>{images.map((im, i) => <Image key={i} image={im} x={i * 2} y={0} width={2} height={2} fit="fill" />)}</Group>;
}

function Spot({ box, name, plan, onPress }: { box: Box; name?: string; plan?: string; onPress: () => void }) {
  const text = <Text style={styles.plan} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.2}>{plan ?? 'Surprise'}</Text>;
  return (
    <View style={{ position: 'absolute', left: box.x, top: box.y, width: box.w }} pointerEvents="box-none">
      {name
        ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Start with ${name}, ${plan}`} style={{ height: box.h }} />
        : <View accessible accessibilityLabel="Surprise card, turns over when you finish" style={{ height: box.h }} pointerEvents="none" />}
      <View style={{ marginHorizontal: box.w < 96 ? 0 : -4, marginTop: 6 }} pointerEvents="none">{text}</View>
    </View>
  );
}

function Green({ label, onPress, style }: { label: string; onPress: () => void; style?: object }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.green, { opacity: pressed ? 0.82 : 1 }, style]}>
      <Text style={styles.greenText} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  head: { position: 'absolute', left: 20, right: 70 },
  title: { fontFamily: 'Antonio_700Bold', fontSize: 34, lineHeight: 42, color: PAPER },
  body: { fontFamily: 'InstrumentSans_500Medium', fontSize: 16, lineHeight: 22, color: SOFT },
  strong: { fontFamily: 'InstrumentSans_600SemiBold', color: PAPER, fontSize: 18, lineHeight: 26 },
  middle: { textAlign: 'center' },
  plan: { fontFamily: 'InstrumentSans_600SemiBold', fontSize: 15, lineHeight: 20, color: SOFT, textAlign: 'center' },
  green: { height: 62, borderRadius: 14, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  greenText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 20, color: INK },
  link: { height: 50, alignItems: 'center', justifyContent: 'center' },
  x: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', width: 22, height: 2.6, borderRadius: 2, backgroundColor: PAPER },
});
