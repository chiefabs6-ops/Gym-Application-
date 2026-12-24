/**
 * Which step may follow which. Fingers, timers and animations all report at their own time, so a late one
 * ("the cards are dealt" after you already pressed Back) must simply not count.
 */
export type Phase = 'warm' | 'table' | 'lifted' | 'open' | 'dealt' | 'workout' | 'closing';
export type Event = 'warm' | 'ready' | 'lift' | 'tear' | 'dealt' | 'lay' | 'start' | 'close' | 'closed';

const RULES: Record<Event, Partial<Record<Phase, Phase>>> = {
  warm: { warm: 'warm', table: 'warm' },
  ready: { warm: 'table' },
  lift: { table: 'lifted' },
  tear: { lifted: 'open' },
  dealt: { open: 'dealt' },
  /** Straight to the dealt cards, when nothing may move. */
  lay: { table: 'dealt' },
  start: { open: 'workout', dealt: 'workout' },
  /** A closed pack just lies down again; the rest needs a short fade first. */
  close: { lifted: 'table', open: 'closing', dealt: 'closing', workout: 'closing' },
  closed: { closing: 'table' },
};

/** The next step, or null when this can't happen now. */
export const next = (phase: Phase, event: Event): Phase | null => RULES[event][phase] ?? null;

/** The same steps as numbers, for the UI thread. */
export const AT: Record<Phase, number> = { warm: -1, closing: -1, table: 0, lifted: 1, open: 2, dealt: 3, workout: 4 };
