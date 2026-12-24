import { Asset } from 'expo-asset';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { AppState } from 'react-native';
import { phoneIsLoud } from '../modules/ringer';

/** What you hear and feel. Regenerate the sounds with `npm run sounds`. */
const FILES = {
  crackle: [require('../assets/sounds/crackle.wav'), 5],
  rip: [require('../assets/sounds/rip.wav'), 1],
  burst: [require('../assets/sounds/burst.wav'), 1],
  deal: [require('../assets/sounds/deal.wav'), 4],
  flip: [require('../assets/sounds/flip.wav'), 4],
  land: [require('../assets/sounds/land.wav'), 1],
} as const;
export type Sound = keyof typeof FILES;

const pool: Partial<Record<Sound, { players: AudioPlayer[]; next: number }>> = {};
export const options = { sound: true, buzz: true };
let loud = true;

/** Loaded from the phone's own storage before the first pack opens, so nothing waits. */
let loading: Promise<void> | undefined;
export const loadSounds = () => (loading ??= load().catch((e: unknown) => {
  loading = undefined; // try again next time
  throw e;
}));

async function load() {
  await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false });
  for (const name of Object.keys(FILES) as Sound[]) {
    const [file, count] = FILES[name], asset = Asset.fromModule(file);
    await asset.downloadAsync();
    pool[name] = { next: 0, players: Array.from({ length: count }, () => createAudioPlayer({ uri: asset.localUri ?? asset.uri })) };
  }
}

/** Call as an opening starts: the phone's silent switch is read once, not on every sound. */
export const checkSilent = () => { loud = phoneIsLoud(); };

export function play(name: Sound, volume = 1) {
  const set = pool[name];
  if (!options.sound || !loud || !set || AppState.currentState !== 'active') return;
  const player = set.players[set.next++ % set.players.length]!;
  try {
    player.volume = volume;
    void player.seekTo(0);
    player.play();
  } catch {
    // A missed sound is not worth stopping for.
  }
}

const H = Haptics.AndroidHaptics;
const KINDS = {
  // The two finest ones came with Android 14; older phones get the clock tick.
  tick: () => Haptics.performAndroidHapticsAsync(H.Segment_Tick).catch(() => Haptics.performAndroidHapticsAsync(H.Clock_Tick)),
  fine: () => Haptics.performAndroidHapticsAsync(H.Segment_Frequent_Tick).catch(() => Haptics.performAndroidHapticsAsync(H.Clock_Tick)),
  soft: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  mid: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  hard: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
} as const;
export type Buzz = keyof typeof KINDS;

export function buzz(kind: Buzz) {
  if (!options.buzz || AppState.currentState !== 'active') return;
  KINDS[kind]().catch(() => undefined);
}
