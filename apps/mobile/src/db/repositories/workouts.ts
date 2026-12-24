import {
  expandTemplateSets,
  normalizeGroups,
  type PreviousSource,
  type SetRow,
  type TemplateExercise,
  type SetType,
  type TrackingType,
  type WorkoutTemplateRow,
} from '@gym/shared';
import { db } from '../client';
import {
  deleteRecord,
  getRecord,
  stageCreate,
  stageDelete,
  stageUpdate,
  updateRecord,
  write,
  type RowPatch,
  type StagedMutation,
} from '../mutate';
import {
  fillFromLast,
  matchPrevious,
  occurrenceAt,
  PREVIOUS_SETS_SQL,
  previousSetsParams,
  type PreviousQuery,
  type PreviousSet,
} from '../matchPrevious';
import { getUserId } from './user';

/**
 * Workout write API. Every function stages its mutations inside write(), so the reads it
 * depends on (next order_index, previous set, current row) happen under the write lock.
 */

const emptySet = (
  userId: string,
  sessionExerciseId: string,
  orderIndex: number,
  reps: number | null = null,
  weightKg: number | null = null,
  durationS: number | null = null,
  distanceM: number | null = null,
) =>
  stageCreate('sets', {
    user_id: userId,
    session_exercise_id: sessionExerciseId,
    order_index: orderIndex,
    set_type: 'working',
    weight_kg: weightKg,
    reps,
    rpe: null,
    is_completed: false,
    completed_at: null,
    duration_s: durationS,
    distance_m: distanceM,
    notes: null,
  });

/** Last time's ticked sets of an exercise. */
export const lastSets = (query: PreviousQuery) => db.getAllAsync<PreviousSet>(PREVIOUS_SETS_SQL, previousSetsParams(query));

/** Each routine exercise's sets, with last time's numbers unless the routine keeps its own. */
async function plannedSets(
  template: WorkoutTemplateRow,
  planned: readonly TemplateExercise[],
  source: PreviousSource,
  before: number | null = null,
) {
  if (template.keep_numbers) return planned.map(expandTemplateSets);
  const types = new Map(
    (await db.getAllAsync<{ id: string; tracking_type: TrackingType }>('SELECT id, tracking_type FROM exercise_definitions')).map(
      (e) => [e.id, e.tracking_type],
    ),
  );
  const ids = planned.map((te) => te.exercise_id);
  return Promise.all(
    planned.map(async (te, i) =>
      fillFromLast(
        expandTemplateSets(te),
        await lastSets({
          exerciseId: te.exercise_id,
          excludeSessionId: '',
          templateId: source === 'same_routine' ? template.id : null,
          before,
          occurrence: occurrenceAt(ids, i),
          strict: true, // a new back-off slot keeps the routine's numbers, not the heavy slot's
        }),
        { repRange: te.rep_min !== null && te.rep_max !== null, type: types.get(te.exercise_id) ?? 'weight_reps' },
      ),
    ),
  );
}

export interface StartOptions {
  templateId?: string | null;
  title?: string | null;
  /** Copy the exercises and sets of this (finished) session: History → "Repeat workout". */
  repeatOf?: string | null;
  /** Training-plan day this workout counts as. undefined = the routine's own day (if any). */
  planDayId?: string | null;
  /** Workout tab "Start empty workout": exercises built in the draft editor. No routine row is written. */
  draft?: TemplateExercise[];
  /** Which workout "last time's numbers" come from (Settings → Previous values from). */
  previousSource?: PreviousSource;
  /** Logging a workout that already took place (createPastSession): when it was. Its numbers come from before it. */
  past?: { start_time: number; end_time: number };
}

/** Creates a session (optionally expanded from a template or a past session) in one atomic commit. */
export async function startSession(opts: StartOptions = {}): Promise<string> {
  if (opts.repeatOf) return repeatSession(opts.repeatOf);
  const userId = await getUserId();
  let sessionId = '';

  await write(async () => {
    const template: WorkoutTemplateRow | null = opts.templateId
      ? await getRecord('workout_templates', opts.templateId)
      : null;

    const session = stageCreate('workout_sessions', {
      user_id: userId,
      template_id: template?.id ?? null,
      plan_day_id: opts.planDayId !== undefined ? opts.planDayId : (template?.plan_day_id ?? null),
      title: opts.title ?? template?.title ?? null,
      start_time: opts.past?.start_time ?? Date.now(),
      end_time: opts.past?.end_time ?? null,
      notes: null,
      rpe: null,
    });
    sessionId = session.row.id;
    const staged: StagedMutation[] = [session];

    const planned = [...(opts.draft ?? template?.template_exercises ?? [])].sort((a, b) => a.order_index - b.order_index);
    // A draft's numbers were typed just now, so they stay.
    const setsOf =
      template && !opts.draft
        ? await plannedSets(template, planned, opts.previousSource ?? 'last_session', opts.past?.start_time ?? null)
        : planned.map(expandTemplateSets);
    planned.forEach((te, i) => {
      const se = stageCreate('session_exercises', {
        user_id: userId,
        session_id: session.row.id,
        exercise_id: te.exercise_id,
        order_index: i,
        notes: te.notes?.trim() || null,
        rest_seconds: te.rest_seconds,
        superset_group: te.superset_group ?? null,
      });
      staged.push(se);
      setsOf[i]!.forEach((planned, n) => {
        const set = emptySet(userId, se.row.id, n, planned.reps, planned.weight_kg, planned.duration_s, planned.distance_m);
        set.row.set_type = planned.set_type;
        staged.push(set);
      });
    });
    return staged;
  });

  return sessionId;
}

/** History → "Log a past workout": a finished workout with nothing ticked yet, to be filled in. Never in the future. */
export async function createPastSession(o: {
  templateId: string | null;
  title: string | null;
  start_time: number;
  end_time: number;
  previousSource?: PreviousSource;
}): Promise<string> {
  if (o.end_time < o.start_time || o.end_time > Date.now()) throw new Error('A past workout must have ended already');
  return startSession({
    templateId: o.templateId,
    title: o.title,
    previousSource: o.previousSource,
    past: { start_time: o.start_time, end_time: o.end_time },
  });
}

/**
 * Starts a new session that copies a past one: same title/routine link, same exercises in order, and each
 * set's type, weight and reps as the new (unticked) sets. Unticked sets of the source are skipped unless an
 * exercise had none ticked, so the copy matches what was actually done.
 */
async function repeatSession(sourceId: string): Promise<string> {
  const userId = await getUserId();
  let sessionId = '';

  await write(async () => {
    const source = await getRecord('workout_sessions', sourceId);
    if (!source || source.deleted_at !== null) throw new Error(`workout_sessions/${sourceId} not found`);
    const exercises = await db.getAllAsync<{
      id: string;
      exercise_id: string;
      rest_seconds: number | null;
      superset_group: string | null;
    }>(
      `SELECT id, exercise_id, rest_seconds, superset_group FROM session_exercises
       WHERE session_id = ? AND deleted_at IS NULL ORDER BY order_index`,
      [sourceId],
    );
    const sets = await db.getAllAsync<
      Pick<SetRow, 'set_type' | 'weight_kg' | 'reps' | 'duration_s' | 'distance_m'> & { se: string; done: number }
    >(
      `SELECT s.session_exercise_id AS se, s.set_type, s.weight_kg, s.reps, s.duration_s, s.distance_m, s.is_completed AS done
       FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
       WHERE se.session_id = ? AND s.deleted_at IS NULL ORDER BY s.order_index`,
      [sourceId],
    );

    const session = stageCreate('workout_sessions', {
      user_id: userId,
      template_id: source.template_id,
      plan_day_id: source.plan_day_id,
      title: source.title,
      start_time: Date.now(),
      end_time: null,
      notes: null,
      rpe: null,
    });
    sessionId = session.row.id;
    const staged: StagedMutation[] = [session];

    exercises.forEach((e, i) => {
      const se = stageCreate('session_exercises', {
        user_id: userId,
        session_id: session.row.id,
        exercise_id: e.exercise_id,
        order_index: i,
        notes: null,
        rest_seconds: e.rest_seconds,
        superset_group: e.superset_group,
      });
      staged.push(se);
      const all = sets.filter((s) => s.se === e.id);
      const done = all.filter((s) => s.done === 1);
      const copy = done.length > 0 ? done : all;
      if (copy.length === 0) staged.push(emptySet(userId, se.row.id, 0));
      copy.forEach((s, n) => {
        const set = emptySet(userId, se.row.id, n, s.reps, s.weight_kg, s.duration_s, s.distance_m);
        set.row.set_type = s.set_type;
        staged.push(set);
      });
    });
    return staged;
  });

  return sessionId;
}

export async function addExerciseToSession(sessionId: string, exerciseId: string): Promise<void> {
  const userId = await getUserId();
  await write(async () => {
    const next = await db.getFirstAsync<{ n: number }>(
      `SELECT COALESCE(MAX(order_index) + 1, 0) AS n FROM session_exercises WHERE session_id = ? AND deleted_at IS NULL`,
      [sessionId],
    );
    const se = stageCreate('session_exercises', {
      user_id: userId,
      session_id: sessionId,
      exercise_id: exerciseId,
      order_index: next?.n ?? 0,
      notes: null,
      rest_seconds: null,
      superset_group: null,
    });
    return [se, emptySet(userId, se.row.id, 0)];
  });
}

/** Appends a set, pre-filled from the previous set of the same exercise. */
export async function addSet(sessionExerciseId: string): Promise<void> {
  const userId = await getUserId();
  await write(async () => {
    const last = await db.getFirstAsync<
      Pick<SetRow, 'order_index' | 'weight_kg' | 'reps' | 'set_type' | 'duration_s' | 'distance_m'>
    >(
      `SELECT order_index, weight_kg, reps, set_type, duration_s, distance_m FROM sets
       WHERE session_exercise_id = ? AND deleted_at IS NULL ORDER BY order_index DESC LIMIT 1`,
      [sessionExerciseId],
    );
    const staged = emptySet(
      userId,
      sessionExerciseId,
      (last?.order_index ?? -1) + 1,
      last?.reps ?? null,
      last?.weight_kg ?? null,
      last?.duration_s ?? null,
      last?.distance_m ?? null,
    );
    staged.row.set_type = !last || last.set_type === 'warmup' ? 'working' : last.set_type;
    return [staged];
  });
}

export const updateSet = (id: string, patch: RowPatch<'sets'>) => updateRecord('sets', id, patch);

/**
 * When a set ticked now counts as done. In a finished workout (edited from History) that's next to its neighbours,
 * not today: records are judged in time order, so "now" would put it after sets that really came later.
 */
async function tickTime(setId: string): Promise<number> {
  const row = await db.getFirstAsync<{ end_time: number | null; before: number | null; after: number | null }>(
    `SELECT ws.end_time,
       (SELECT MAX(p.completed_at) FROM sets p WHERE p.session_exercise_id = s.session_exercise_id
          AND p.deleted_at IS NULL AND p.is_completed = 1 AND p.order_index < s.order_index) AS before,
       (SELECT MIN(n.completed_at) FROM sets n WHERE n.session_exercise_id = s.session_exercise_id
          AND n.deleted_at IS NULL AND n.is_completed = 1 AND n.order_index > s.order_index) AS after
     FROM sets s
     JOIN session_exercises se ON se.id = s.session_exercise_id
     JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE s.id = ?`,
    [setId],
  );
  if (!row || row.end_time === null) return Date.now();
  return row.before ?? row.after ?? row.end_time;
}

export const setCompleted = (id: string, completed: boolean) =>
  write(async () => [
    await stageUpdate('sets', id, { is_completed: completed, completed_at: completed ? await tickTime(id) : null }),
  ]);

/** Deletes a set and returns it as it was, for "Undo" (null when it was gone already). */
export async function removeSet(id: string): Promise<SetRow | null> {
  const row = await getRecord('sets', id);
  if (!row || row.deleted_at !== null) return null;
  await deleteRecord('sets', id);
  return row;
}

/**
 * "Undo" for removeSet: deleted rows never come back (sync rule), so this is a new set with the same values in the same
 * place. Sets added there meanwhile move down one. Returns the new id, or null when its exercise is gone too.
 */
export async function restoreSet(row: SetRow): Promise<string | null> {
  let newId: string | null = null;
  await write(async () => {
    const exercise = await getRecord('session_exercises', row.session_exercise_id);
    if (!exercise || exercise.deleted_at !== null) return [];
    const { id: _id, created_at: _c, updated_at: _u, deleted_at: _d, ...fields } = row;
    const staged = stageCreate('sets', fields);
    newId = staged.row.id;
    const after = await db.getAllAsync<{ id: string; order_index: number }>(
      `SELECT id, order_index FROM sets
       WHERE session_exercise_id = ? AND deleted_at IS NULL AND order_index >= ? ORDER BY order_index`,
      [row.session_exercise_id, row.order_index],
    );
    // Its place is still free unless a set was added there.
    if (after[0]?.order_index !== row.order_index) return [staged];
    return [staged, ...(await Promise.all(after.map((s) => stageUpdate('sets', s.id, { order_index: s.order_index + 1 }))))];
  });
  return newId;
}

/**
 * Rewrites a workout's superset groups from the ordered list of its exercises' group values (as produced by
 * linkWithNext / unlinkFromNext in @gym/shared). Only rows whose group changed are written.
 */
export const setSessionSupersets = (sessionId: string, groups: readonly (string | null)[]) =>
  write(async () => {
    const rows = await db.getAllAsync<{ id: string; superset_group: string | null }>(
      `SELECT id, superset_group FROM session_exercises WHERE session_id = ? AND deleted_at IS NULL ORDER BY order_index`,
      [sessionId],
    );
    const clean = normalizeGroups(groups);
    return Promise.all(
      rows.map((r, i) =>
        (clean[i] ?? null) === r.superset_group
          ? null
          : stageUpdate('session_exercises', r.id, { superset_group: clean[i] ?? null }),
      ),
    );
  });

/**
 * Moves an exercise from one place to another in a workout (drag and drop). Superset groups are re-checked
 * afterwards, so moving an exercise out of (or into the middle of) a superset leaves no half-superset behind.
 */
export const reorderSessionExercise = (sessionId: string, from: number, to: number) =>
  write(async () => {
    const rows = await db.getAllAsync<{ id: string; order_index: number; superset_group: string | null }>(
      `SELECT id, order_index, superset_group FROM session_exercises
       WHERE session_id = ? AND deleted_at IS NULL ORDER BY order_index`,
      [sessionId],
    );
    if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return [];
    const order = [...rows];
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved!);
    const groups = normalizeGroups(order.map((r) => r.superset_group));
    return Promise.all(
      order.map((r, i) =>
        r.order_index === i && r.superset_group === groups[i]
          ? null
          : stageUpdate('session_exercises', r.id, { order_index: i, superset_group: groups[i] ?? null }),
      ),
    );
  });

/** Moves an exercise one place up (-1) or down (+1); see reorderSessionExercise. */
export const moveSessionExercise = (sessionId: string, index: number, delta: -1 | 1) =>
  reorderSessionExercise(sessionId, index, index + delta);

/**
 * Swaps the exercise in a workout slot (e.g. machine taken) while keeping its sets, place and the user's own note.
 * A note that came from the routine is about the old exercise ("seat 4"), so it goes; swapping back returns it.
 */
export const replaceSessionExercise = (sessionExerciseId: string, exerciseId: string) =>
  write(async () => {
    const row = await getRecord('session_exercises', sessionExerciseId);
    if (!row || row.deleted_at !== null) return [];
    const session = await getRecord('workout_sessions', row.session_id);
    const routine = session?.template_id ? await getRecord('workout_templates', session.template_id) : null;
    const routineNote = (id: string) => routine?.template_exercises.find((te) => te.exercise_id === id)?.notes?.trim() || null;
    return [
      await stageUpdate('session_exercises', sessionExerciseId, {
        exercise_id: exerciseId,
        notes: row.notes === routineNote(row.exercise_id) ? routineNote(exerciseId) : row.notes,
      }),
    ];
  });

/**
 * Puts warm-up sets at the start of an exercise: unticked warm-ups already there are replaced, everything else
 * shifts down. Returns how many were inserted.
 */
export async function insertWarmupSets(
  sessionExerciseId: string,
  warmups: readonly { weight_kg: number; reps: number }[],
): Promise<number> {
  if (warmups.length === 0) return 0;
  const userId = await getUserId();
  await write(async () => {
    const sets = await db.getAllAsync<{ id: string; set_type: string; is_completed: number }>(
      `SELECT id, set_type, is_completed FROM sets WHERE session_exercise_id = ? AND deleted_at IS NULL ORDER BY order_index`,
      [sessionExerciseId],
    );
    const replaced = sets.filter((s) => s.set_type === 'warmup' && s.is_completed === 0);
    const kept = sets.filter((s) => !replaced.includes(s));
    const staged: (StagedMutation | null)[] = await Promise.all(replaced.map((s) => stageDelete('sets', s.id)));
    warmups.forEach((w, i) => {
      const set = emptySet(userId, sessionExerciseId, i, w.reps, w.weight_kg);
      set.row.set_type = 'warmup';
      staged.push(set);
    });
    staged.push(...(await Promise.all(kept.map((s, i) => stageUpdate('sets', s.id, { order_index: warmups.length + i })))));
    return staged;
  });
  return warmups.length;
}

/** "Try a heavier weight" → Use: puts the weight in the working sets that aren't ticked yet. Warm-ups and drop sets stay. */
export const applyWorkingWeight = (sessionExerciseId: string, weightKg: number) =>
  write(async () => {
    const sets = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM sets WHERE session_exercise_id = ? AND deleted_at IS NULL AND is_completed = 0
         AND set_type NOT IN ('warmup', 'drop')`,
      [sessionExerciseId],
    );
    return Promise.all(sets.map((s) => stageUpdate('sets', s.id, { weight_kg: weightKg })));
  });

export interface NextSet {
  setId: string;
  exerciseIndex: number;
  restSeconds: number | null;
}

/**
 * The set "Complete set" (lock-screen notification) should log: the first unticked set of the exercise at
 * `fromIndex`, else of the exercises after it, else before it. Empty values are filled in from the same set
 * last time (like the ghost values in the app, from the same `source`). Returns null when every set is done.
 */
export async function prepareNextSet(
  sessionId: string,
  fromIndex: number,
  source: PreviousSource = 'last_session',
): Promise<NextSet | null> {
  let result: NextSet | null = null;
  await write(async () => {
    const rows = await db.getAllAsync<{
      id: string;
      se_id: string;
      exercise_id: string;
      rest_seconds: number | null;
      ex_order: number;
      is_completed: number;
      weight_kg: number | null;
      reps: number | null;
      duration_s: number | null;
      distance_m: number | null;
      set_type: SetType;
    }>(
      `SELECT s.id, se.id AS se_id, se.exercise_id, se.rest_seconds, se.order_index AS ex_order, s.is_completed,
              s.weight_kg, s.reps, s.duration_s, s.distance_m, s.set_type
       FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
       WHERE se.session_id = ? AND s.deleted_at IS NULL AND se.deleted_at IS NULL
       ORDER BY se.order_index, s.order_index`,
      [sessionId],
    );
    // Every exercise, including ones with no sets, so indexes match the workout pager.
    const slots = await db.getAllAsync<{ id: string; exercise_id: string }>(
      `SELECT id, exercise_id FROM session_exercises WHERE session_id = ? AND deleted_at IS NULL ORDER BY order_index`,
      [sessionId],
    );
    const exerciseOrder = slots.map((r) => r.id);
    const order = exerciseOrder.map((_, i) => i);
    const from = Math.min(Math.max(0, fromIndex), Math.max(0, order.length - 1));
    const search = [...order.slice(from), ...order.slice(0, from)];
    let target: (typeof rows)[number] | undefined;
    for (const i of search) {
      target = rows.find((r) => r.se_id === exerciseOrder[i] && r.is_completed === 0);
      if (target) break;
    }
    if (!target) return [];

    const exRows = rows.filter((r) => r.se_id === target!.se_id);
    const position = exRows.findIndex((r) => r.id === target!.id);
    const templateId = source === 'same_routine' ? ((await getRecord('workout_sessions', sessionId))?.template_id ?? null) : null;
    const exerciseIndex = exerciseOrder.indexOf(target.se_id);
    const previous = await lastSets({
      exerciseId: target.exercise_id,
      excludeSessionId: sessionId,
      templateId,
      occurrence: occurrenceAt(slots.map((r) => r.exercise_id), exerciseIndex),
    });
    const ghost = matchPrevious(exRows, previous)[position];
    result = { setId: target.id, exerciseIndex, restSeconds: target.rest_seconds };
    if (!ghost) return [];
    const patch: RowPatch<'sets'> = {};
    for (const col of ['weight_kg', 'reps', 'duration_s', 'distance_m'] as const) {
      if (target[col] === null && ghost[col] !== null) patch[col] = ghost[col];
    }
    return Object.keys(patch).length ? [await stageUpdate('sets', target.id, patch)] : [];
  });
  return result;
}

export const updateSessionExerciseRest = (id: string, seconds: number | null) =>
  updateRecord('session_exercises', id, { rest_seconds: seconds });

export const updateSetNotes = (id: string, notes: string | null) =>
  updateRecord('sets', id, { notes: notes?.trim() ? notes.trim().slice(0, 500) : null });

export const updateSessionExerciseNotes = (id: string, notes: string | null) =>
  updateRecord('session_exercises', id, { notes: notes?.trim() ? notes.trim() : null });

export const removeSessionExercise = (id: string) =>
  write(async () => {
    const sets = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM sets WHERE session_exercise_id = ? AND deleted_at IS NULL`,
      [id],
    );
    return Promise.all([...sets.map((s) => stageDelete('sets', s.id)), stageDelete('session_exercises', id)]);
  });

/**
 * History → edit details. Duration is edited by moving end_time. A new start_time moves the whole workout: its end
 * (unless given too) and the time of every ticked set shift by the same amount, so history, records and the plan
 * follow. A workout can't be moved into the future.
 */
export const updateSessionDetails = (id: string, fields: RowPatch<'workout_sessions'>) =>
  write(async () => {
    const patch = { ...fields };
    if ('title' in patch) patch.title = patch.title?.trim() || null;
    if ('notes' in patch) patch.notes = patch.notes?.trim() || null;
    const session = await getRecord('workout_sessions', id);
    if (!session) return [await stageUpdate('workout_sessions', id, patch)];
    const delta = patch.start_time !== undefined ? patch.start_time - session.start_time : 0;
    if (delta !== 0 && patch.end_time === undefined && session.end_time !== null) patch.end_time = session.end_time + delta;
    const timesChanged = delta !== 0 || (patch.end_time !== undefined && patch.end_time !== session.end_time);
    if (timesChanged && Math.max(patch.start_time ?? 0, patch.end_time ?? 0) > Date.now()) {
      throw new Error('A workout can’t end in the future');
    }
    if (delta === 0) return [await stageUpdate('workout_sessions', id, patch)];
    const sets = await db.getAllAsync<{ id: string; completed_at: number }>(
      `SELECT s.id, s.completed_at FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
       WHERE se.session_id = ? AND s.completed_at IS NOT NULL AND s.deleted_at IS NULL AND se.deleted_at IS NULL`,
      [id],
    );
    return Promise.all([
      stageUpdate('workout_sessions', id, patch),
      ...sets.map((s) => stageUpdate('sets', s.id, { completed_at: s.completed_at + delta })),
    ]);
  });

/** Moves a workout to another start time, keeping its length. */
export const moveSession = (id: string, start_time: number) => updateSessionDetails(id, { start_time });

/** Ends a workout now, or at `end_time` ("Forgot to tap Finish?"), but never before its start or its last ticked set. */
export const finishSession = (id: string, fields: { notes?: string | null; rpe?: number | null; end_time?: number } = {}) =>
  write(async () => {
    const floor = await db.getFirstAsync<{ t: number }>(
      `SELECT MAX(ws.start_time, COALESCE((
         SELECT MAX(s.completed_at) FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
         WHERE se.session_id = ws.id AND s.is_completed = 1 AND s.deleted_at IS NULL AND se.deleted_at IS NULL), 0)) AS t
       FROM workout_sessions ws WHERE ws.id = ?`,
      [id],
    );
    return [
      await stageUpdate('workout_sessions', id, { ...fields, end_time: Math.max(fields.end_time ?? Date.now(), floor?.t ?? 0) }),
    ];
  });

/** Tombstones the session and its whole subtree. */
export const discardSession = (id: string) =>
  write(async () => {
    const exercises = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM session_exercises WHERE session_id = ? AND deleted_at IS NULL`,
      [id],
    );
    const sets = await db.getAllAsync<{ id: string }>(
      `SELECT s.id FROM sets s JOIN session_exercises se ON se.id = s.session_exercise_id
       WHERE se.session_id = ? AND s.deleted_at IS NULL`,
      [id],
    );
    return Promise.all([
      ...sets.map((s) => stageDelete('sets', s.id)),
      ...exercises.map((e) => stageDelete('session_exercises', e.id)),
      stageDelete('workout_sessions', id),
    ]);
  });
