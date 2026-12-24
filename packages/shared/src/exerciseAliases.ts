const gid = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;

/**
 * Nicknames people type instead of the canonical name, by canonical exercise id. Used by the exercise search.
 * Singular only: the search also finds plurals ("chin ups").
 */
export const EXERCISE_ALIASES: Record<string, readonly string[]> = {
  [gid(1)]: ['bench', 'flat bench', 'bench press'],
  [gid(3)]: ['pec fly', 'cable fly'],
  [gid(4)]: ['pushup', 'press up', 'pressup'],
  [gid(7)]: ['lat pull', 'lat pull down'],
  [gid(8)]: ['pullup'],
  [gid(9)]: ['ohp', 'military press', 'standing press'],
  [gid(14)]: ['skullcrusher', 'lying triceps extension'],
  [gid(15)]: ['back squat'],
  [gid(18)]: ['rdl', 'stiff leg deadlift'],
  [gid(35)]: ['pec fly'],
  [gid(36)]: ['pec fly'],
  [gid(37)]: ['pec fly', 'butterfly', 'machine fly'],
  [gid(41)]: ['ohp'],
  [gid(50)]: ['rear foot elevated split squat'],
  [gid(53)]: ['facepull', 'rear delt'],
  [gid(54)]: ['chinup'],
  [gid(55)]: ['traps'],
  [gid(56)]: ['assisted pullup', 'assisted chin up', 'assisted chinup'],
  [gid(60)]: ['rdl', 'stiff leg deadlift'],
  [gid(63)]: ['abductor', 'outer thigh'],
  [gid(64)]: ['adductor', 'inner thigh'],
  [gid(66)]: ['kneeling crunch'],
  [gid(67)]: ['hyperextension', 'lower back'],
  [gid(68)]: ['air squat'],
  [gid(69)]: ['hip bridge'],
  [gid(70)]: ['band row'],
};
