import { describe, expect, it } from 'vitest';
import { DEFAULT_EXERCISES } from '@gym/shared';
import { matchesWords, normaliseQuery, searchExercises } from '../src/db/search';
import * as builtinFoods from '../src/db/repositories/builtinFoods';

const list = DEFAULT_EXERCISES.map((e) => ({ id: e.id, name: e.name, primary_muscle: e.primary_muscle, equipment: e.equipment }));
const names = (q: string) => searchExercises(list, q).map((e) => e.name);

describe('searchExercises', () => {
  it('finds Bicep Curl (Dumbbell) with words in any order and with "db"', () => {
    for (const q of ['dumbbell curl', 'curl dumbbell', 'db curl', 'DB  Curl']) {
      expect(names(q), q).toContain('Bicep Curl (Dumbbell)');
    }
  });

  it('expands db and bb as whole words only', () => {
    expect(names('bb squat')).toEqual(['Front Squat (Barbell)', 'Squat (Barbell)']);
    expect(names('db').every((n) => /Dumbbell/.test(n))).toBe(true);
    // "dbl" is not "db": nothing contains it.
    expect(names('dbl')).toEqual([]);
  });

  it('finds exercises by nickname', () => {
    expect(names('rdl')).toEqual(['Romanian Deadlift (Barbell)', 'Romanian Deadlift (Dumbbell)']);
    expect(names('ohp')).toContain('Overhead Press (Barbell)');
    expect(names('military press')).toEqual(['Overhead Press (Barbell)']);
    expect(names('skullcrusher')).toEqual(['Skull Crusher (EZ Bar)']);
    expect(names('pec fly')).toContain('Pec Deck (Machine)');
    expect(names('lat pull')).toContain('Lat Pulldown (Cable)');
    expect(names('chins')).toEqual(['Chin Up', 'Assisted Pull Up (Machine)']);
  });

  it('matches muscle and equipment', () => {
    expect(names('hamstrings')).toContain('Lying Leg Curl (Machine)');
    expect(names('cable triceps')).toContain('Triceps Pushdown (Rope)');
  });

  it('ignores accents and case', () => {
    expect(names('RÓMANIAN')).toContain('Romanian Deadlift (Barbell)');
    expect(normaliseQuery('Śmietana Łódź')).toBe('smietana lodz');
  });

  it('puts names that start with the query first, then words that start with it, then the rest', () => {
    const custom = (name: string) => ({ id: name, name, primary_muscle: 'chest', equipment: 'other' });
    const order = (q: string, all: string[]) => searchExercises(all.map(custom), q).map((e) => e.name);
    expect(order('row', ['Arrow Press', 'Bent Row', 'Row', 'A Row'])).toEqual(['Row', 'A Row', 'Bent Row', 'Arrow Press']);
    // "chin" is also inside "machine": chin-ups must not drown in machines.
    expect(names('chin').slice(0, 2)).toEqual(['Chin Up', 'Assisted Pull Up (Machine)']);
  });

  it('still finds a custom exercise by the short word in its own name', () => {
    const own = [
      { id: 'a', name: 'BB Shrug', primary_muscle: 'back', equipment: 'dumbbell' },
      { id: 'b', name: 'DB Row', primary_muscle: 'back', equipment: 'other' },
    ];
    expect(searchExercises(own, 'bb shrug').map((e) => e.id)).toEqual(['a']);
    expect(searchExercises(own, 'db row').map((e) => e.id)).toEqual(['b']);
    // "bb" is inside "dumbbell", but that isn't what was typed.
    expect(searchExercises(own, 'bb').map((e) => e.id)).toEqual(['a']);
  });

  it('finds plurals and muscle names people type', () => {
    for (const q of ['push ups', 'pushups', 'press ups']) expect(names(q), q).toEqual(['Push Up']);
    for (const q of ['pull up', 'pull ups', 'pull-ups', 'pullup', 'pullups']) expect(names(q), q).toEqual(['Pull Up', 'Assisted Pull Up (Machine)']);
    for (const q of ['chin up', 'chin ups', 'chinup', 'chinups']) expect(names(q), q).toEqual(['Chin Up', 'Assisted Pull Up (Machine)']);
    expect(names('squats')).toEqual(names('squat'));
    expect(names('squats')[0]).toBe('Squat (Barbell)');
    expect(names('crunches')).toEqual(['Cable Crunch (Cable)']);
    for (const [q, name] of [['deadlifts', 'Deadlift (Barbell)'], ['dips', 'Dip'], ['side planks', 'Side Plank'], ['face pulls', 'Face Pull (Cable)'], ['facepull', 'Face Pull (Cable)'], ['calf raises', 'Seated Calf Raise (Machine)']] as const) {
      expect(names(q)[0], q).toBe(name);
    }
    expect(names('pus')).not.toContain('Pull Up'); // half of "push", not a plural
    expect(names('hip bridge')).toEqual(['Glute Bridge']);
    expect(names('abs')).toContain('Plank');
  });

  it('compares other alphabets and symbols as they are', () => {
    const own = [{ id: 'a', name: 'Жим лёжа', primary_muscle: 'chest', equipment: 'other' }];
    expect(searchExercises(own, 'жим')).toHaveLength(1);
    expect(searchExercises(own, 'тяга')).toEqual([]);
    expect(names('%')).toEqual([]);
  });

  it('returns the list unchanged for an empty query and an empty list for no match', () => {
    expect(searchExercises(list, '')).toBe(list);
    expect(searchExercises(list, '   ')).toBe(list);
    expect(names('zzzz')).toEqual([]);
  });

  it('does not change the input list', () => {
    const copy = [...list];
    searchExercises(list, 'curl');
    expect(list).toEqual(copy);
  });
});

describe('moved helpers', () => {
  it('are still exported from builtinFoods', () => {
    expect(builtinFoods.normaliseQuery).toBe(normaliseQuery);
    expect(builtinFoods.matchesWords).toBe(matchesWords);
    expect(matchesWords('Whole Milk', ['milk', 'whole'])).toBe(true);
  });
});
