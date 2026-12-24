import type { SharedValue } from 'react-native-reanimated';

/** Every moving number of the opening, in one place. All of them live on the UI thread. */
export interface Stage {
  /** Which pack is in the middle; between two packs while you swipe. */
  pick: SharedValue<number>;
  /** 0 = on the table, 1 = lifted up in front of you. */
  lift: SharedValue<number>;
  /** 0 to 1, and which side the tear started from (1 = left). */
  tear: SharedValue<number>;
  side: SharedValue<number>;
  /** The loose strip flying off. */
  strip: SharedValue<number>;
  /** Seconds since the pack opened; -1 = still closed. */
  t: SharedValue<number>;
  /** 0 to 1: the chosen card flies to the workout, the others to the tray. */
  take: SharedValue<number>;
  chosen: SharedValue<number>;
  /** Phone tilt, about -1 to 1. */
  tilt: SharedValue<{ x: number; y: number }>;
  clock: SharedValue<number>;
}

export interface Size { width: number; height: number; top: number; bottom: number }

/** Where the lifted pack sits, and how big. */
export const lifted = (s: Size) => ({ x: s.width / 2, y: s.top + (s.height - s.top - s.bottom) * 0.44, scale: Math.min(1.2, (s.width * 0.7) / 232) });
export const onTable = (s: Size) => ({ x: s.width / 2, y: s.top + 76 + 166 });
