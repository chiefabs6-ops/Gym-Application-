import type { ExerciseCategory, Equipment, MuscleGroup } from './domain';
import type { TrackingType } from './tracking';

/**
 * Canonical exercise library. Fixed UUIDs so the server seed and the on-device
 * seed agree without a network round-trip. Never change an existing id.
 */
export interface DefaultExercise {
  id: string;
  name: string;
  primary_muscle: MuscleGroup;
  equipment: Equipment;
  category: ExerciseCategory;
  tracking_type: TrackingType;
}

const gid = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;

/** Logging type per canonical exercise; everything not listed is weight × reps. */
const TRACKING: Record<number, TrackingType> = {
  4: 'reps_only', // Push Up
  8: 'weighted_bodyweight', // Pull Up
  22: 'duration', // Plank
  23: 'reps_only', // Hanging Leg Raise
  24: 'distance_duration', // Running
  25: 'distance_duration', // Cycling
  26: 'distance_duration', // Rowing (Machine)
  39: 'reps_only', // Band Pull-Apart
  44: 'weighted_bodyweight', // Dip
  45: 'duration', // Battle Rope
  54: 'weighted_bodyweight', // Chin Up
  56: 'assisted_bodyweight', // Assisted Pull Up (Machine)
  67: 'reps_only', // Back Extension
  68: 'reps_only', // Bodyweight Squat
  69: 'reps_only', // Glute Bridge
  70: 'reps_only', // Row (Resistance Band)
  71: 'duration', // Side Plank
};

const BASE: readonly Omit<DefaultExercise, 'tracking_type'>[] = [
  { id: gid(1), name: 'Bench Press (Barbell)', primary_muscle: 'chest', equipment: 'barbell', category: 'strength' },
  { id: gid(2), name: 'Incline Bench Press (Dumbbell)', primary_muscle: 'chest', equipment: 'dumbbell', category: 'strength' },
  { id: gid(3), name: 'Chest Fly (Cable)', primary_muscle: 'chest', equipment: 'cable', category: 'strength' },
  { id: gid(4), name: 'Push Up', primary_muscle: 'chest', equipment: 'bodyweight', category: 'bodyweight' },
  { id: gid(5), name: 'Deadlift (Barbell)', primary_muscle: 'back', equipment: 'barbell', category: 'strength' },
  { id: gid(6), name: 'Bent Over Row (Barbell)', primary_muscle: 'back', equipment: 'barbell', category: 'strength' },
  { id: gid(7), name: 'Lat Pulldown (Cable)', primary_muscle: 'back', equipment: 'cable', category: 'strength' },
  { id: gid(8), name: 'Pull Up', primary_muscle: 'back', equipment: 'bodyweight', category: 'bodyweight' },
  { id: gid(9), name: 'Overhead Press (Barbell)', primary_muscle: 'shoulders', equipment: 'barbell', category: 'strength' },
  { id: gid(10), name: 'Lateral Raise (Dumbbell)', primary_muscle: 'shoulders', equipment: 'dumbbell', category: 'strength' },
  { id: gid(11), name: 'Bicep Curl (Dumbbell)', primary_muscle: 'biceps', equipment: 'dumbbell', category: 'strength' },
  { id: gid(12), name: 'Hammer Curl (Dumbbell)', primary_muscle: 'biceps', equipment: 'dumbbell', category: 'strength' },
  { id: gid(13), name: 'Triceps Pushdown (Straight Bar)', primary_muscle: 'triceps', equipment: 'cable', category: 'strength' },
  { id: gid(14), name: 'Skull Crusher (EZ Bar)', primary_muscle: 'triceps', equipment: 'barbell', category: 'strength' },
  { id: gid(15), name: 'Squat (Barbell)', primary_muscle: 'quads', equipment: 'barbell', category: 'strength' },
  { id: gid(16), name: 'Leg Press (Machine)', primary_muscle: 'quads', equipment: 'machine', category: 'strength' },
  { id: gid(17), name: 'Leg Extension (Machine)', primary_muscle: 'quads', equipment: 'machine', category: 'strength' },
  { id: gid(18), name: 'Romanian Deadlift (Barbell)', primary_muscle: 'hamstrings', equipment: 'barbell', category: 'strength' },
  { id: gid(19), name: 'Lying Leg Curl (Machine)', primary_muscle: 'hamstrings', equipment: 'machine', category: 'strength' },
  { id: gid(20), name: 'Hip Thrust (Barbell)', primary_muscle: 'glutes', equipment: 'barbell', category: 'strength' },
  { id: gid(21), name: 'Standing Calf Raise (Machine)', primary_muscle: 'calves', equipment: 'machine', category: 'strength' },
  { id: gid(22), name: 'Plank', primary_muscle: 'core', equipment: 'bodyweight', category: 'duration' },
  { id: gid(23), name: 'Hanging Leg Raise', primary_muscle: 'core', equipment: 'bodyweight', category: 'bodyweight' },
  { id: gid(24), name: 'Running', primary_muscle: 'cardio', equipment: 'none', category: 'cardio' },
  { id: gid(25), name: 'Cycling', primary_muscle: 'cardio', equipment: 'none', category: 'cardio' },
  { id: gid(26), name: 'Rowing (Machine)', primary_muscle: 'cardio', equipment: 'machine', category: 'cardio' },
  // Added 2026-10-08 (user request): more upper-body staples.
  { id: gid(27), name: 'Seated Row (Cable)', primary_muscle: 'back', equipment: 'cable', category: 'strength' },
  { id: gid(28), name: 'Bicep Curl (Cable)', primary_muscle: 'biceps', equipment: 'cable', category: 'strength' },
  { id: gid(29), name: 'Hammer Curl (Cable Rope)', primary_muscle: 'biceps', equipment: 'cable', category: 'strength' },
  { id: gid(30), name: 'Zottman Curl (Dumbbell)', primary_muscle: 'forearms', equipment: 'dumbbell', category: 'strength' },
  { id: gid(31), name: 'Wrist Curl (Dumbbell)', primary_muscle: 'forearms', equipment: 'dumbbell', category: 'strength' },
  { id: gid(32), name: 'Reverse Wrist Curl (Dumbbell)', primary_muscle: 'forearms', equipment: 'dumbbell', category: 'strength' },
  { id: gid(33), name: 'Wrist Rotation (Dumbbell)', primary_muscle: 'forearms', equipment: 'dumbbell', category: 'strength' },
  { id: gid(34), name: 'Incline Bench Press (Barbell)', primary_muscle: 'chest', equipment: 'barbell', category: 'strength' },
  { id: gid(35), name: 'Chest Fly (Dumbbell)', primary_muscle: 'chest', equipment: 'dumbbell', category: 'strength' },
  { id: gid(36), name: 'Incline Chest Fly (Dumbbell)', primary_muscle: 'chest', equipment: 'dumbbell', category: 'strength' },
  { id: gid(37), name: 'Pec Deck (Machine)', primary_muscle: 'chest', equipment: 'machine', category: 'strength' },
  { id: gid(38), name: 'Lateral Raise (Cable)', primary_muscle: 'shoulders', equipment: 'cable', category: 'strength' },
  { id: gid(39), name: 'Band Pull-Apart', primary_muscle: 'shoulders', equipment: 'band', category: 'strength' },
  { id: gid(40), name: 'Rear Delt Fly (Dumbbell)', primary_muscle: 'shoulders', equipment: 'dumbbell', category: 'strength' },
  { id: gid(41), name: 'Shoulder Press (Dumbbell)', primary_muscle: 'shoulders', equipment: 'dumbbell', category: 'strength' },
  { id: gid(42), name: 'Shoulder Press (Machine)', primary_muscle: 'shoulders', equipment: 'machine', category: 'strength' },
  { id: gid(43), name: 'Triceps Pushdown (Rope)', primary_muscle: 'triceps', equipment: 'cable', category: 'strength' },
  { id: gid(44), name: 'Dip', primary_muscle: 'triceps', equipment: 'bodyweight', category: 'bodyweight' },
  // Added 2026-10-09 (user request): conditioning, logged as timed sets (interval timer).
  { id: gid(45), name: 'Battle Rope', primary_muscle: 'full_body', equipment: 'other', category: 'duration' },
  { id: gid(46), name: 'Decline Chest Press (Cable)', primary_muscle: 'chest', equipment: 'cable', category: 'strength' },
  // Added 2026-12-24 (list approved by Daniel, improvements plan task 20).
  { id: gid(47), name: 'Bench Press (Dumbbell)', primary_muscle: 'chest', equipment: 'dumbbell', category: 'strength' },
  { id: gid(48), name: 'Bent Over Row (Dumbbell)', primary_muscle: 'back', equipment: 'dumbbell', category: 'strength' },
  { id: gid(49), name: 'Walking Lunge (Dumbbell)', primary_muscle: 'quads', equipment: 'dumbbell', category: 'strength' },
  { id: gid(50), name: 'Bulgarian Split Squat (Dumbbell)', primary_muscle: 'quads', equipment: 'dumbbell', category: 'strength' },
  { id: gid(51), name: 'Front Squat (Barbell)', primary_muscle: 'quads', equipment: 'barbell', category: 'strength' },
  { id: gid(52), name: 'Seated Leg Curl (Machine)', primary_muscle: 'hamstrings', equipment: 'machine', category: 'strength' },
  { id: gid(53), name: 'Face Pull (Cable)', primary_muscle: 'shoulders', equipment: 'cable', category: 'strength' },
  { id: gid(54), name: 'Chin Up', primary_muscle: 'back', equipment: 'bodyweight', category: 'bodyweight' },
  { id: gid(55), name: 'Shrug (Dumbbell)', primary_muscle: 'back', equipment: 'dumbbell', category: 'strength' },
  { id: gid(56), name: 'Assisted Pull Up (Machine)', primary_muscle: 'back', equipment: 'machine', category: 'bodyweight' },
  { id: gid(57), name: 'Goblet Squat (Dumbbell)', primary_muscle: 'quads', equipment: 'dumbbell', category: 'strength' },
  { id: gid(58), name: 'Chest Press (Machine)', primary_muscle: 'chest', equipment: 'machine', category: 'strength' },
  { id: gid(59), name: 'Seated Row (Machine)', primary_muscle: 'back', equipment: 'machine', category: 'strength' },
  { id: gid(60), name: 'Romanian Deadlift (Dumbbell)', primary_muscle: 'hamstrings', equipment: 'dumbbell', category: 'strength' },
  { id: gid(61), name: 'Overhead Triceps Extension (Cable)', primary_muscle: 'triceps', equipment: 'cable', category: 'strength' },
  { id: gid(62), name: 'Preacher Curl (EZ Bar)', primary_muscle: 'biceps', equipment: 'barbell', category: 'strength' },
  { id: gid(63), name: 'Hip Abduction (Machine)', primary_muscle: 'glutes', equipment: 'machine', category: 'strength' },
  { id: gid(64), name: 'Hip Adduction (Machine)', primary_muscle: 'glutes', equipment: 'machine', category: 'strength' },
  { id: gid(65), name: 'Seated Calf Raise (Machine)', primary_muscle: 'calves', equipment: 'machine', category: 'strength' },
  { id: gid(66), name: 'Cable Crunch (Cable)', primary_muscle: 'core', equipment: 'cable', category: 'strength' },
  { id: gid(67), name: 'Back Extension', primary_muscle: 'back', equipment: 'bodyweight', category: 'bodyweight' },
  { id: gid(68), name: 'Bodyweight Squat', primary_muscle: 'quads', equipment: 'bodyweight', category: 'bodyweight' },
  { id: gid(69), name: 'Glute Bridge', primary_muscle: 'glutes', equipment: 'bodyweight', category: 'bodyweight' },
  { id: gid(70), name: 'Row (Resistance Band)', primary_muscle: 'back', equipment: 'band', category: 'bodyweight' },
  { id: gid(71), name: 'Side Plank', primary_muscle: 'core', equipment: 'bodyweight', category: 'duration' },
];

export const DEFAULT_EXERCISES: readonly DefaultExercise[] = BASE.map((e) => ({
  ...e,
  tracking_type: TRACKING[Number(e.id.slice(-12))] ?? 'weight_reps',
}));
