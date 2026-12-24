import {
  formatDuration,
  summarizeTemplateExercise,
  supersetLabels,
  type TemplateExercise,
} from '@gym/shared';

/** What the preview needs to know about an exercise definition. A missing row means it was deleted. */
export interface PreviewExercise {
  id: string;
  name: string;
  archived_at: number | null;
}

export interface PreviewRow {
  key: string;
  name: string;
  /** "3 × 8–12", "3 sets · 1:00". */
  summary: string;
  /** "A1", "A2" … for a superset, else null. */
  superset: string | null;
  note: string | null;
  /** The exercise is gone or archived; the row stays so the routine still reads whole. */
  status: 'removed' | 'archived' | null;
}

/** The time every set of an exercise asks for, if there is one. */
function timeTarget(te: TemplateExercise): number | null {
  if (te.target_duration_s) return te.target_duration_s;
  const times = (te.sets ?? []).map((s) => s.duration_s);
  const first = times[0];
  return first && times.every((t) => t === first) ? first : null;
}

export function previewRows(
  exercises: readonly TemplateExercise[],
  known: ReadonlyMap<string, PreviewExercise>,
): PreviewRow[] {
  const labels = supersetLabels(exercises.map((te) => te.superset_group));
  return exercises.map((te, i) => {
    const def = known.get(te.exercise_id);
    const seconds = timeTarget(te);
    const note = te.notes?.trim();
    return {
      key: `${i}:${te.exercise_id}`,
      name: def ? def.name : 'Removed exercise',
      summary: [summarizeTemplateExercise(te), seconds ? formatDuration(seconds) : null].filter(Boolean).join(' · '),
      superset: labels[i] ?? null,
      note: note ? note : null,
      status: !def ? 'removed' : def.archived_at !== null ? 'archived' : null,
    };
  });
}

/** Parses a stored routine; a damaged value gives an empty list instead of breaking the sheet. */
export function parseTemplateExercises(raw: string | null | undefined): TemplateExercise[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    // Older routines miss newer fields; fill them so the summary never prints "undefined".
    return (v as Partial<TemplateExercise>[])
      .filter((te) => te && typeof te.exercise_id === 'string')
      .map(
        (te) =>
          ({
            target_sets: 1,
            target_reps: null,
            rep_min: null,
            rep_max: null,
            sets: null,
            target_duration_s: null,
            superset_group: null,
            notes: null,
            ...te,
          }) as TemplateExercise,
      );
  } catch {
    return [];
  }
}
