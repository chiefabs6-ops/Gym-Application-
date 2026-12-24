import { describe, expect, it } from 'vitest';
import { DEFAULT_EXERCISES } from '../exercises';
import { FORM_GUIDES, getFormGuide } from '../formGuides';
import { categoryFor } from '../tracking';

describe('canonical exercises', () => {
  it('have unique ids and names', () => {
    expect(new Set(DEFAULT_EXERCISES.map((e) => e.id)).size).toBe(DEFAULT_EXERCISES.length);
    expect(new Set(DEFAULT_EXERCISES.map((e) => e.name.toLowerCase())).size).toBe(DEFAULT_EXERCISES.length);
  });

  it('log the right fields, with a category that fits', () => {
    const type = (name: string) => DEFAULT_EXERCISES.find((e) => e.name === name)!.tracking_type;
    expect(type('Chin Up')).toBe('weighted_bodyweight');
    expect(type('Assisted Pull Up (Machine)')).toBe('assisted_bodyweight');
    expect(type('Side Plank')).toBe('duration');
    for (const n of ['Back Extension', 'Bodyweight Squat', 'Glute Bridge', 'Row (Resistance Band)']) expect(type(n), n).toBe('reps_only');
    expect(type('Goblet Squat (Dumbbell)')).toBe('weight_reps');
    for (const e of DEFAULT_EXERCISES.filter((x) => Number(x.id.slice(-12)) >= 47)) expect(e.category, e.name).toBe(categoryFor(e.tracking_type));
  });
});

describe('form guides', () => {
  it('covers every canonical exercise', () => {
    const missing = DEFAULT_EXERCISES.filter((e) => !FORM_GUIDES[e.id]).map((e) => e.name);
    expect(missing).toEqual([]);
  });

  it('has at least one step for each guide', () => {
    for (const guide of Object.values(FORM_GUIDES)) expect(guide.steps.length).toBeGreaterThan(0);
  });

  it('gives the exercises added on 2026-12-24 (ids 47–71) 4–5 steps and 3 mistakes', () => {
    const added = DEFAULT_EXERCISES.filter((e) => Number(e.id.slice(-12)) >= 47);
    expect(added).toHaveLength(25);
    for (const e of added) {
      const { steps, avoid } = FORM_GUIDES[e.id]!;
      expect(steps.length, e.name).toBeGreaterThanOrEqual(4);
      expect(steps.length, e.name).toBeLessThanOrEqual(5);
      expect(avoid, e.name).toHaveLength(3);
    }
  });

  it('returns null for exercises without a guide', () => {
    expect(getFormGuide('00000000-0000-4000-8000-999999999999')).toBeNull();
  });
});
