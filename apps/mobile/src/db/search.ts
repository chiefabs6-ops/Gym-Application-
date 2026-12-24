import { EXERCISE_ALIASES } from '@gym/shared';

/** Same normalisation as the build script's name_search: lowercase ASCII words ("Śmietana" and "smietana" match). */
export const normaliseQuery = (q: string) =>
  // ł is a letter of its own, not l + an accent, so NFKD leaves it.
  q.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** True when every word (already normalised) appears in the text, in any order. */
export function matchesWords(text: string, words: string[]): boolean {
  const name = normaliseQuery(text);
  return words.every((w) => name.includes(w));
}

/** True when a name has every word of what was typed, in any order, whatever the case and accents. */
export function matchesName(name: string, query: string): boolean {
  const phrase = normaliseQuery(query);
  // Nothing left after normalising (another alphabet, only symbols): compare the text as it is.
  return phrase === '' ? name.toLowerCase().includes(query.trim().toLowerCase()) : matchesWords(name, phrase.split(' '));
}

/** Short words that also stand for something else. As typed they only match a whole word ("bb" is inside "dumbbell"). */
const WORD_EXPANSIONS: Record<string, string> = { db: 'dumbbell', bb: 'barbell', abs: 'core' };

/** "squats" → "squat", "crunches" → "crunch"; other words stay as they are ("press"). */
const singular = (w: string) => (/(ch|sh|ss|x)es$/.test(w) ? w.slice(0, -2) : /[^s]s$/.test(w) ? w.slice(0, -1) : w);

interface SearchableExercise {
  id: string;
  name: string;
  primary_muscle: string;
  equipment: string;
}

/**
 * Exercises that contain every word of the query (any order) in the name, a nickname, the muscle or the equipment.
 * "db" and "bb" also count as dumbbell and barbell, and a plural finds the singular. Names that start with the query
 * come first, then nicknames that do, then exercises where the words start a word ("chin" in "chin up"), then the rest
 * ("chin" in "machine"); each group A–Z.
 * An empty query returns the list unchanged.
 */
export function searchExercises<T extends SearchableExercise>(list: T[], query: string): T[] {
  if (query.trim() === '') return list;
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  const phrase = normaliseQuery(query);
  if (phrase === '') return list.filter((e) => matchesName(e.name, query)).sort(byName);

  const words = phrase.split(' ').map((w) => ({ w, full: WORD_EXPANSIONS[w], one: singular(w) }));
  const onePhrase = words.map((x) => x.one).join(' ');
  // The spaces make "starts a word" and "is a whole word" plain text checks. A singular only counts as a whole word, so
  // half-typed words ("pus" for "push") don't bring up others.
  const spaced = (s: string) => ` ${normaliseQuery(s)} `;
  const starts = (s: string) => spaced(s).startsWith(` ${phrase}`) || spaced(s).startsWith(` ${onePhrase} `);
  const ranked: { e: T; rank: number }[] = [];
  for (const e of list) {
    const aliases = EXERCISE_ALIASES[e.id] ?? [];
    const text = spaced(`${e.name} ${aliases.join(' ')} ${e.primary_muscle} ${e.equipment}`);
    const found = words.every(({ w, full, one }) =>
      full ? text.includes(` ${w} `) || text.includes(full) : text.includes(w) || text.includes(` ${one} `),
    );
    if (!found) continue;
    const startsWord = words.every(({ w, full, one }) => text.includes(` ${w}`) || text.includes(` ${one} `) || (!!full && text.includes(` ${full}`)));
    ranked.push({ e, rank: starts(e.name) ? 0 : aliases.some(starts) ? 1 : startsWord ? 2 : 3 });
  }
  return ranked.sort((a, b) => a.rank - b.rank || byName(a.e, b.e)).map((r) => r.e);
}
