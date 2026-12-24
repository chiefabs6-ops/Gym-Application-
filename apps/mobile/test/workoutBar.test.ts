import { describe, expect, it } from 'vitest';
import type { TemplateExercise } from '@gym/shared';
import {
  barSpokenLabel,
  barTitle,
  formatCountdown,
  phaseText,
  showWorkoutBar,
  WORKOUT_BAR_HEIGHT,
} from '../src/components/workoutBarText';
import { parseTemplateExercises, previewRows, type PreviewExercise } from '../src/components/routinePreview';

const te = (over: Partial<TemplateExercise> = {}): TemplateExercise => ({
  exercise_id: 'e1',
  order_index: 0,
  target_sets: 3,
  target_reps: 10,
  rest_seconds: null,
  target_weight_kg: null,
  rep_min: null,
  rep_max: null,
  sets: null,
  target_duration_s: null,
  target_distance_m: null,
  superset_group: null,
  auto_next: null,
  notes: null,
  ...over,
});
const known = (...defs: PreviewExercise[]) => new Map(defs.map((d) => [d.id, d]));

describe('running workout bar text', () => {
  it('names the workout by its title, else "Workout"', () => {
    expect(barTitle('Push A')).toBe('Push A');
    expect(barTitle('  ')).toBe('Workout');
    expect(barTitle(null)).toBe('Workout');
  });

  it('formats countdowns from the part second up', () => {
    expect(formatCountdown(74_000)).toBe('1:14');
    expect(formatCountdown(73_001)).toBe('1:14');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-5)).toBe('0:00');
    expect(formatCountdown(3_725_000)).toBe('1:02:05');
  });

  it('writes rest and interval phases', () => {
    expect(phaseText('Rest', 74_000, false)).toBe('Rest 1:14');
    expect(phaseText('Work', 42_000, true)).toBe('Work 0:42 paused');
  });

  it('has one spoken label, without the changing time', () => {
    expect(barSpokenLabel('Push A')).toBe('Workout running, Push A. Tap to go back to it');
    expect(barSpokenLabel(null)).toBe('Workout running, Workout. Tap to go back to it');
  });

  it('shows on every tab but Workout, and only while a workout runs', () => {
    expect(showWorkoutBar('s1', '/history')).toBe(true);
    expect(showWorkoutBar('s1', '/food')).toBe(true);
    expect(showWorkoutBar('s1', '/')).toBe(false);
    expect(showWorkoutBar('s1', '/workout/abc')).toBe(false); // a page over the tabs
    expect(showWorkoutBar(null, '/history')).toBe(false);
  });

  it('is at least 48 px high', () => {
    expect(WORKOUT_BAR_HEIGHT).toBeGreaterThanOrEqual(48);
  });
});

describe('routine preview rows', () => {
  it('summarises sets and reps, and shows the exercise note', () => {
    const rows = previewRows(
      [te({ rep_min: 8, rep_max: 12, target_reps: null, notes: ' Pause at the bottom ' })],
      known({ id: 'e1', name: 'Bench press', archived_at: null }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: 'Bench press',
      summary: '3 × 8–12',
      note: 'Pause at the bottom',
      superset: null,
      status: null,
    });
  });

  it('adds time targets, from the exercise or from equal per-set times', () => {
    const d = known({ id: 'e1', name: 'Plank', archived_at: null });
    expect(previewRows([te({ target_reps: null, target_duration_s: 60 })], d)[0]!.summary).toBe('3 sets · 1:00');
    const sets = [
      { set_type: 'working' as const, reps: null, weight_kg: null, duration_s: 45, distance_m: null },
      { set_type: 'working' as const, reps: null, weight_kg: null, duration_s: 45, distance_m: null },
    ];
    expect(previewRows([te({ sets })], d)[0]!.summary).toBe('2 sets · 0:45');
    expect(previewRows([te({ sets: [sets[0]!, { ...sets[1]!, duration_s: 30 }] })], d)[0]!.summary).toBe('2 sets');
  });

  it('marks supersets A1, A2 and leaves a lone link unmarked', () => {
    const d = known(
      { id: 'e1', name: 'Curl', archived_at: null },
      { id: 'e2', name: 'Pushdown', archived_at: null },
      { id: 'e3', name: 'Row', archived_at: null },
    );
    const rows = previewRows(
      [
        te({ exercise_id: 'e1', superset_group: 'g' }),
        te({ exercise_id: 'e2', superset_group: 'g' }),
        te({ exercise_id: 'e3', superset_group: 'x' }),
      ],
      d,
    );
    expect(rows.map((r) => r.superset)).toEqual(['A1', 'A2', null]);
  });

  it('keeps removed and archived exercises in the list', () => {
    const rows = previewRows(
      [te({ exercise_id: 'gone' }), te({ exercise_id: 'old' }), te({ exercise_id: 'e1' })],
      known({ id: 'old', name: 'Old lift', archived_at: 1 }, { id: 'e1', name: 'Squat', archived_at: null }),
    );
    expect(rows.map((r) => [r.name, r.status])).toEqual([
      ['Removed exercise', 'removed'],
      ['Old lift', 'archived'],
      ['Squat', null],
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(3);
  });

  it('survives damaged or old stored routines', () => {
    expect(parseTemplateExercises(null)).toEqual([]);
    expect(parseTemplateExercises('not json')).toEqual([]);
    expect(parseTemplateExercises('{"a":1}')).toEqual([]);
    const old = parseTemplateExercises(JSON.stringify([{ exercise_id: 'e1', order_index: 0, target_sets: 3, target_reps: 10, rest_seconds: null }, null]));
    expect(old).toHaveLength(1);
    expect(previewRows(old, known({ id: 'e1', name: 'Squat', archived_at: null }))[0]!.summary).toBe('3 × 10');
  });
});
