import { AppState } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { afterSetCompleted, resolveRestSeconds, type PRKind } from '@gym/shared';
import { db } from '../db/client';
import { getRecord } from '../db/mutate';
import * as workouts from '../db/repositories/workouts';
import { getSavePrompt, type SavePrompt } from '../db/repositories/plan';
import { runAutoBackup } from '../services/backup';
import { evaluateCompletedSet, getSessionPRs } from '../services/prEngine';
import { useIntervalRunStore } from './intervalRunStore';
import { useRestTimerStore } from './restTimerStore';
import { getSettings, useSettingsStore } from './settingsStore';
import { useStopwatchStore } from './stopwatchStore';
import { kvStorage } from './storage';

/** Set while a session is being created, so a double tap can't start two workouts. */
let starting = false;

/**
 * Active workout engine (singleton store).
 *
 * Workout DATA lives in SQLite (screens read it with useLiveQuery); this store only holds
 * which session is active plus ephemeral UI state such as PR badges. All writes go through
 * the repositories, which commit locally and enqueue for sync.
 */
interface ActiveWorkoutState {
  sessionId: string | null;
  startedAt: number | null;
  /** setId → records broken when it was completed. */
  prHits: Record<string, PRKind[]>;
  /** Focused exercise in the pager. Persisted so a relaunch reopens the same exercise. */
  currentIndex: number;
  /** Interval timer "auto-start next set" chosen in this workout (session_exercise id → on/off). Beats the routine's. */
  autoNext: Record<string, boolean>;

  setCurrentIndex: (index: number) => void;
  /** In-workout auto-start toggle: applies to this workout and is remembered for the exercise. */
  setAutoNext: (sessionExerciseId: string, exerciseId: string, on: boolean) => Promise<void>;

  /** The Workout tab has an unsaved "New workout" with exercises in it: starting another workout would drop it. */
  draftOpen: boolean;
  setDraftOpen: (open: boolean) => void;

  /** The workout just finished: the Workout tab shows its summary, and after that "Save as routine?". */
  summaryFor: string | null;
  closeSummary: () => void;
  /** Set after finishing a workout that wasn't started from a routine: Workout tab asks "Save as routine?". */
  savePrompt: SavePrompt | null;
  clearSavePrompt: () => void;
  /** Exercises (session_exercise ids) whose "Try a heavier weight" was closed in this workout. */
  loadHintsClosed: Record<string, true>;
  closeLoadHint: (sessionExerciseId: string) => void;
  start: (opts?: workouts.StartOptions) => Promise<void>;
  restore: () => Promise<void>;
  addExercise: (exerciseId: string) => Promise<void>;
  addSet: (sessionExerciseId: string) => Promise<void>;
  /** `skipRest`: mid-superset (more exercises to do in this round), so no rest timer yet. */
  toggleSetComplete: (
    setId: string,
    completed: boolean,
    restSeconds?: number | null,
    opts?: { skipRest?: boolean },
  ) => Promise<void>;
  /**
   * Ticks a set and runs the workout flow: superset → straight to the next member (no rest), end of a round /
   * normal exercise → rest timer. Used by the workout screen, the lock-screen mode and the notification button.
   */
  completeSet: (setId: string, restSeconds?: number | null) => Promise<void>;
  /** Re-judges every PR badge after its set was edited, retyped, unticked, deleted or its exercise replaced. */
  recheckPrHits: () => Promise<void>;
  /** Lock-screen "Complete set": logs the next unticked set (from the exercise on screen). */
  completeNextSet: () => Promise<boolean>;
  /** `end_time`: when the workout really ended ("Forgot to tap Finish?"); left out = now. */
  finish: (fields?: { notes?: string | null; rpe?: number | null; end_time?: number }) => Promise<void>;
  discard: () => Promise<void>;
}

export const useActiveWorkoutStore = create<ActiveWorkoutState>()(
  persist(
    (set, get) => ({
      sessionId: null,
      startedAt: null,
      prHits: {},
      currentIndex: 0,
      autoNext: {},

      draftOpen: false,
      setDraftOpen: (open) => set({ draftOpen: open }),

      summaryFor: null,
      closeSummary: () => set({ summaryFor: null }),
      savePrompt: null,
      clearSavePrompt: () => set({ savePrompt: null }),
      loadHintsClosed: {},
      closeLoadHint: (sessionExerciseId) => set({ loadHintsClosed: { ...get().loadHintsClosed, [sessionExerciseId]: true } }),
      setCurrentIndex: (index) => set({ currentIndex: Math.max(0, index) }),

      setAutoNext: async (sessionExerciseId, exerciseId, on) => {
        set({ autoNext: { ...get().autoNext, [sessionExerciseId]: on } });
        const settings = getSettings();
        await useSettingsStore.getState().update({ exercise_auto_next: { ...settings.exercise_auto_next, [exerciseId]: on } });
      },

      start: async (opts) => {
        if (get().sessionId || starting) return;
        starting = true;
        try {
          const sessionId = await workouts.startSession({ previousSource: getSettings().previous_source, ...opts });
          set({ sessionId, startedAt: Date.now(), prHits: {}, currentIndex: 0, autoNext: {}, loadHintsClosed: {}, summaryFor: null });
        } finally {
          starting = false;
        }
      },

      /** Drop a persisted sessionId whose session was finished/deleted (e.g. on another device). */
      restore: async () => {
        const { sessionId } = get();
        if (!sessionId) return;
        const session = await getRecord('workout_sessions', sessionId);
        if (!session || session.end_time !== null || session.deleted_at !== null) {
          await useIntervalRunStore.getState().cancel();
          set({ sessionId: null, startedAt: null, prHits: {}, currentIndex: 0, autoNext: {} });
        } else {
          set({ startedAt: session.start_time });
        }
      },

      addExercise: async (exerciseId) => {
        const { sessionId } = get();
        if (sessionId) await workouts.addExerciseToSession(sessionId, exerciseId);
      },

      addSet: async (sessionExerciseId) => {
        await workouts.addSet(sessionExerciseId);
        await useIntervalRunStore.getState().extend(sessionExerciseId);
      },

      toggleSetComplete: async (setId, completed, restSeconds, opts) => {
        await workouts.setCompleted(setId, completed);
        if (!completed) {
          const { [setId]: _removed, ...rest } = get().prHits;
          set({ prHits: rest });
          return;
        }

        const hits = await evaluateCompletedSet(setId);
        if (hits.length > 0) set({ prHits: { ...get().prHits, [setId]: hits } });

        const settings = getSettings();
        // An interval run owns rest while it's going (see intervalRunStore).
        if (opts?.skipRest || !settings.rest_auto_start || useIntervalRunStore.getState().run) return;
        const info = await db.getFirstAsync<{ set_type: string; exercise_id: string }>(
          `SELECT s.set_type, se.exercise_id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
           WHERE s.id = ?`,
          [setId],
        );
        const seconds = resolveRestSeconds(settings, {
          exerciseId: info?.exercise_id ?? '',
          sessionRest: restSeconds ?? null,
          isWarmup: info?.set_type === 'warmup',
        });
        // A rest of 0 means "no rest" (e.g. supersets or a routine set to 0 s).
        if (seconds > 0) await useRestTimerStore.getState().start(seconds);
      },

      recheckPrHits: async () => {
        const { sessionId, prHits } = get();
        const ids = Object.keys(prHits);
        if (!sessionId || ids.length === 0) return;
        // Same rule as History: a set is judged only against sets done before it, so fixing a later set
        // never takes an earned badge off an earlier one. Only already-badged sets are re-judged.
        const fresh = await getSessionPRs(sessionId);
        if (get().sessionId !== sessionId) return;
        // Merge into the latest state: a set ticked while this ran keeps its new badge.
        const next = { ...get().prHits };
        for (const id of ids) {
          if (fresh[id]) next[id] = fresh[id]!;
          else delete next[id];
        }
        set({ prHits: next });
      },

      completeSet: async (setId, restSeconds) => {
        // The page on screen when the set was ticked: a swipe after this cancels the auto-advance below.
        const { sessionId, currentIndex: fromIndex } = get();
        if (!sessionId) return;
        // LEFT JOIN: exercises without sets still count, so indexes match the workout pager.
        const rows = await db.getAllAsync<{ se_id: string; g: string | null; set_id: string | null; done: number | null }>(
          `SELECT se.id AS se_id, se.superset_group AS g, s.id AS set_id, s.is_completed AS done
           FROM session_exercises se LEFT JOIN sets s ON s.session_exercise_id = se.id AND s.deleted_at IS NULL
           WHERE se.session_id = ? AND se.deleted_at IS NULL ORDER BY se.order_index, s.order_index`,
          [sessionId],
        );
        const exercises = [...new Set(rows.map((r) => r.se_id))];
        const groups = exercises.map((id) => rows.find((r) => r.se_id === id)!.g);
        const at = exercises.indexOf(rows.find((r) => r.set_id === setId)?.se_id ?? '');
        const flow =
          at >= 0
            ? afterSetCompleted(groups, at, (i) =>
                rows.some((r) => r.se_id === exercises[i] && r.set_id !== null && r.done === 0 && r.set_id !== setId),
              )
            : { skipRest: false, nextIndex: null };
        await get().toggleSetComplete(setId, true, restSeconds, { skipRest: flow.skipRest });
        // A short beat so the tick animation is seen before the next exercise (superset member, or the exercise
        // after a finished one) slides in. Skipped if the user moved or unticked the set in the meantime.
        if (flow.nextIndex !== null) {
          const next = flow.nextIndex;
          const advance = async () => {
            if (get().sessionId !== sessionId || get().currentIndex !== fromIndex) return;
            const r = await db.getFirstAsync<{ done: number }>(`SELECT is_completed AS done FROM sets WHERE id = ?`, [setId]);
            if (r?.done === 1 && get().sessionId === sessionId && get().currentIndex === fromIndex) set({ currentIndex: next });
          };
          // In the background (notification button) there is no animation to wait for, and Android holds JS timers.
          if (AppState.currentState !== 'active') await advance();
          else setTimeout(() => void advance(), 450);
        }
      },

      completeNextSet: async () => {
        const { sessionId, currentIndex } = get();
        if (!sessionId) return false;
        const next = await workouts.prepareNextSet(sessionId, currentIndex, getSettings().previous_source);
        if (!next) return false;
        // A stopwatch running on this set: the time it measured is the set's time.
        const measured = useStopwatchStore.getState().stop(next.setId);
        if (measured > 0) await workouts.updateSet(next.setId, { duration_s: measured });
        if (next.exerciseIndex !== currentIndex) set({ currentIndex: next.exerciseIndex });
        await get().completeSet(next.setId, next.restSeconds);
        return true;
      },

      finish: async (fields) => {
        const { sessionId } = get();
        if (!sessionId) return;
        // Log interval sets that ended while the app was asleep, then end the run.
        await useIntervalRunStore.getState().reconcile();
        await useIntervalRunStore.getState().cancel();
        await workouts.finishSession(sessionId, fields);
        const savePrompt = await getSavePrompt(sessionId).catch(() => null);
        // The session goes first: ending the rest first would re-post the workout notification just before it's dismissed.
        set({ sessionId: null, startedAt: null, prHits: {}, currentIndex: 0, autoNext: {}, savePrompt, summaryFor: sessionId });
        await useRestTimerStore.getState().stop();
        // Fresh data worth protecting: back up now if automatic backups are on (never throws).
        void runAutoBackup({ force: true });
      },

      discard: async () => {
        const { sessionId } = get();
        if (!sessionId) return;
        await useIntervalRunStore.getState().cancel();
        await workouts.discardSession(sessionId);
        set({ sessionId: null, startedAt: null, prHits: {}, currentIndex: 0, autoNext: {} });
        await useRestTimerStore.getState().stop();
      },
    }),
    {
      name: 'active-workout',
      storage: kvStorage,
      partialize: ({ sessionId, startedAt, prHits, currentIndex, autoNext }) => ({ sessionId, startedAt, prHits, currentIndex, autoNext }),
    },
  ),
);
