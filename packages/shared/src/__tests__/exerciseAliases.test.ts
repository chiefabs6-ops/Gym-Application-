import { describe, expect, it } from 'vitest';
import { DEFAULT_EXERCISES } from '../exercises';
import { EXERCISE_ALIASES } from '../exerciseAliases';

describe('EXERCISE_ALIASES', () => {
  it('only names canonical exercises', () => {
    const ids = new Set(DEFAULT_EXERCISES.map((e) => e.id));
    for (const id of Object.keys(EXERCISE_ALIASES)) expect(ids.has(id), id).toBe(true);
  });

  it('has no empty nicknames', () => {
    for (const names of Object.values(EXERCISE_ALIASES)) {
      expect(names.length).toBeGreaterThan(0);
      for (const n of names) expect(n.trim()).not.toBe('');
    }
  });

  it('covers the common nicknames', () => {
    const all = Object.values(EXERCISE_ALIASES).flat().join(' ').toLowerCase();
    for (const n of ['rdl', 'ohp', 'military press', 'skullcrusher', 'pec fly', 'lat pull', 'chinup', 'bench']) {
      expect(all).toContain(n);
    }
  });
});
