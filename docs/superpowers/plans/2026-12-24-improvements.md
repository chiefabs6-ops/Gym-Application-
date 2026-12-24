# Improvements Implementation Plan (all 12 ideas + polish)

> **For agentic workers:** REQUIRED SUB-SKILL: use the `nick-fury` skill (Daniel's team flow) once this plan is agreed.
> Do one batch at a time. Tick a task only when its "Done when" is met.

**Goal:** build every improvement from the 2026-12-24 app review, in small batches that each work on their own.

**Architecture:** rules and maths go in `packages/shared` as pure, tested functions. Database reads and writes stay in
`apps/mobile/src/db/repositories`. Screens only show and call them. Batches 1–5 don't depend on the new look; batches
6–7 are built after Daniel has picked it.

**Tech stack:** as today (Expo SDK 54, expo-sqlite, zod, Zustand, NativeWind, react-native-svg, vitest). **No new
dependencies.**

**Specs:** [app review](../../app-review-2026-12-24.md) · [plan generator](../specs/2026-12-24-plan-generator-design.md)

**Status (2026-12-24):** everything is built except task 11. Batches 6–7 were built in today's look, because Daniel keeps it
as a theme next to the new one. Each batch had one review; every must-fix finding is fixed and tested. Daniel tried
batches 1–5 and then 6–7 on the phone the same day: "All good" (overall, not line by line). Checklists:
[batches 1–5](#phone-checklist-batches-15) · [batches 6–7](#phone-checklist-batches-67).

## Decisions (Daniel, 2026-12-24)

| Question | Answer |
|---|---|
| Numbers when a routine starts | Last time's. The routine's own only if never done. "Keep fixed numbers" switch per routine |
| Order | Behind-the-scenes and small changes now. Big screens after the new look |
| Finish with nothing ticked | Offer to discard. Nothing is saved, the plan day stays to do |
| Step for "try heavier" | Barbell, machine, cable 2.5 kg; dumbbell 2 kg; changeable per exercise |
| Starter plans | A generator with safety info, rules based on web research |
| New exercises | About 25, list shown first (task 20) |
| Automatic backups | Daily, keep 14 days + one per month for a year |
| Own signing key | Together with the store app (not in this plan) |

## Still needed from Daniel

1. **Task 11:** which contact address may be sent with food lookups?
2. ~~**Task 20:** OK for the exercise list?~~ All 25 approved and built on 2026-12-24.
3. **Tasks 25–32:** the new look.
4. **Task 31:** someone qualified to check the training rules before strangers use them.

## Global constraints

- First: today's bug fixes are tested on the phone and committed (Daniel decides when). This plan builds on them.
- No commits, pushes or releases without Daniel's OK. Checkpoint = `npm run typecheck` + `npm test -w @gym/shared -w @gym/mobile`.
- No emulator. Each batch ends with a short phone checklist for Daniel, a review by `ultron`, and updated `ROADMAP.md` / `CLAUDE.md`.
- `CLAUDE.md` rules hold: writes through `mutate.ts`, never `write()` inside `write()`, every query filters
  `deleted_at IS NULL`, kg and grams in storage, `useUnits()` on screen, migrations only appended, canonical ids never change.
- A new synced **column** needs all four places (zod + `TABLE_SPECS`, mobile migration, `schema.prisma`). Only task 1
  adds one. In `apps/server` only `schema.prisma` is touched, as in 2.15.
- New JSON fields have a zod default, so old backups still restore.
- Everything works in airplane mode. Only tasks 10 and 16 use the network, when tapped.
- Failed saves show `saveFailed`. New buttons are at least 48 px and have a spoken label.

## Review focus

Inputs most likely to go wrong. Each has a test in the task named.

1. A routine has more sets than were done last time (task 1).
2. A backup made before this plan is restored (tasks 1 and 21).
3. A workout is moved across the clock change in March or October (task 22).
4. The user trains in pounds: steps and texts (task 28).
5. A friend with existing data updates the app: no first-launch pages (task 30).

## Overview

"Team" = who builds it in the `nick-fury` flow.

| Batch | Tasks | When |
|---|---|---|
| 1 Workout | 1 last numbers · 2 notes · 3 empty finish · 4 forgotten finish · 5 undo delete · 6 spoken labels · 7 speed | now |
| 2 Backup and settings | 8 backups · 9 food and weight export · 10 what's new · 11 contact address | now |
| 3 Food and body | 12 same as yesterday · 13 recipe amounts · 14 saved meal amounts · 15 torch · 16 ingredient lookup · 17 weight for another day · 18 long charts | now |
| 4 Exercises and routines | 19 search · 20 exercises · 21 plan presets and routine notes | now |
| 5 History | 22 change date · 23 log a past workout · 24 search | now |
| 6 Progress | 25 exercise page · 26 sets per muscle · 27 finish screen · 28 try heavier · 29 running bar, preview, contrast | after the look |
| 7 New users and targets | 30 first launch · 31 plan generator · 32 real maintenance | after the look |

Must come first: 1 → 23, 27, 28 · 15 → 16 · 19 → 20 → 31 · 21 → 31 · 25 → 27 (chart and comparison code).

---

## Batch 1: Workout

### Task 1: Routines start with your last numbers (M, complex)

**Files:** modify `packages/shared/src/tables.ts`, `apps/mobile/src/db/{migrations,matchPrevious}.ts`,
`repositories/{workouts,templates}.ts`, `screens/RoutineBuilderScreen.tsx`, `apps/server/src/db/schema.prisma`;
test `apps/mobile/test/routines.test.ts`, `matchPrevious.test.ts`.

**Interfaces**
- `workout_templates.keep_numbers: boolean` (zod default `false`; SQLite `INTEGER NOT NULL DEFAULT 0`).
- `fillFromLast(planned: TemplateSet[], last: PreviousSet[], repRange: boolean): TemplateSet[]` in `matchPrevious.ts`.
- `lastSets(exerciseId, excludeSessionId, opts: { templateId?: string | null; before?: number | null }): Promise<PreviousSet[]>`
  in `workouts.ts`. `PREVIOUS_SETS_SQL` gets the `before` bound (null = any time). Tasks 23 and 27 use it.

**Rules**
- The routine decides how many sets and which type. Numbers are matched warm-up to warm-up, set to set.
- Weight and reps come from last time. With a rep range (8–12) reps stay empty and the range shows, as today.
- Timed and cardio sets **keep the routine's time and distance** when it has them. Otherwise one short set would shorten every later countdown.
- More sets than last time: the extra ones get last time's final working weight and the routine's reps.
- "Last time" follows Settings → Previous values from. Never done, or `keep_numbers` on: today's behaviour.
- Editor: switch "Keep fixed numbers", hint "Off: starts with what you did last time".

**Tests:** last 62.5 × 10 replaces the routine's 60 × 8 · 4 planned sets, 2 done last time → sets 3–4 get 62.5 and the
routine's 8 · warm-ups match warm-ups · rep range leaves reps null · 60 s stays 60 s after a 35 s set · `keep_numbers`
keeps 60 × 8 · first time uses the routine · a backup without `keep_numbers` restores as `false`.

**Done when:** starting a routine twice in a row shows the first workout's numbers the second time.

### Task 2: Exercise notes come back (S, standard)

**Files:** modify `repositories/workouts.ts`, `components/ExerciseFocusCard.tsx`; test `workouts` cases in `history.test.ts`.

**Interfaces:** `LAST_NOTE_SQL` (binds: exercise id, session to leave out) → newest non-empty note from a finished workout.

**Rules:** shown only while this workout's note is empty: grey text "Last time: seat 4, narrow grip" with **Keep**
(copies it into this workout, still editable). Works the same after "Repeat workout".

**Tests:** newest non-empty note wins over a newer empty one · deleted and unfinished workouts are ignored · Keep saves it.

**Done when:** a note written on Monday shows on Thursday and one tap keeps it.

### Task 3: Finish with nothing ticked (S, standard)

**Files:** modify `components/FinishWorkoutSheet.tsx`.

**Rules:** zero ticked sets → title "Nothing is ticked", text "This workout won't be saved.", buttons **Discard workout**
(at once, no second question) and **Keep going**. No "Finish & save". With one or more ticked sets nothing changes.

**Tests:** extract `finishMode(completed: number): 'empty' | 'normal'` and test 0 and 1. Store test: discarding leaves
`lastPlanDayId` unchanged.

**Done when:** an empty workout never reaches History and the plan still offers the same day.

### Task 4: Forgot to finish (S, standard)

**Files:** create `packages/shared/src/finish.ts`; modify `FinishWorkoutSheet.tsx`, `ActiveWorkoutScreen.tsx`,
`activeWorkoutStore.ts`, `repositories/workouts.ts`.

**Interfaces:** `suggestedEnd(lastTickedAt: number | null, now: number): number | null` (the last tick when it is 60
minutes old or more). `finishSession(id, { notes, rpe, end_time? })`.

**Rules:** choice "End at 18:42" (selected) / "End now". The duration on the sheet follows the choice. The end is never
before the start.

**Tests:** 59 min → null · 60 min → the tick time · no ticks → null · saved `end_time` equals the choice.

**Done when:** finishing the next morning saves the real length.

### Task 5: Undo "Delete set" (S, standard)

**Files:** modify `repositories/workouts.ts`, `components/SetTypeSheet.tsx`; test `history.test.ts`.

**Interfaces:** `removeSet(id): Promise<SetRow | null>` (the row as it was) · `restoreSet(row: SetRow): Promise<string>`.

**Rules:** toast "Set deleted · Undo". Deleted rows never come back to life (sync rule), so Undo writes a **new** row with
the same values, tick and time, in the same place. If a set was added meanwhile, later sets move down one.

**Tests:** values, tick and order return · Undo after "Add set" keeps a clear order · works in a finished workout.

### Task 6: Spoken labels (S, simple)

**Files:** modify `SetRow.tsx`, `FinishWorkoutSheet.tsx`, `WorkoutDetailsSheet.tsx`, `FoodScreen.tsx`.

**Exact labels:** boxes "Weight, set 2", "Reps, set 2", "Time, set 2", "Distance, set 2" (warm-up: "Weight, warm-up 1") ·
effort buttons "Effort 8 of 10" with `accessibilityState.selected` · the meal's ⋯ button "Lunch options".

**Done when:** TalkBack reads each box and says which effort is selected.

### Task 7: Speed with years of data (M, complex)

**Files:** modify `ActiveWorkoutScreen.tsx`, `services/prEngine.ts`, `HistoryScreen.tsx`, `AnalyticsScreen.tsx`,
`repositories/{stats,builtinFoods}.ts`; create `apps/mobile/test/perf.bench.ts` (vitest bench, not part of `npm test`).

**Interfaces:** `ElapsedClock({ startedAt })`, the only part that redraws each second ·
`getSessionPRCounts(ids: string[]): Promise<Record<string, number>>` · `HISTORY_SINCE_SQL` (bind: start time).

**Steps**
- [x] Bench with 600 workouts, 12,000 sets and 300 own foods. Write the times into this plan.
- [x] Clock in its own component; the finish sheet works out the duration when it opens.
- [x] One PR query per History page instead of one per row; Stats reads only the weeks it shows.
- [x] Own foods for search are kept in memory and reloaded when `foods` changes. **Dropped:** search already takes 3 ms.
- [x] Bench again. Drop any change that didn't help.

**Result** (on the PC, `npx vitest bench --run test/perf.bench.ts` in `apps/mobile`):

| What | Before | After |
|---|---|---|
| PR badges for a History page of 50 | 648 ms | 43 ms |
| Stats, weekly totals | 9.6 ms | 0.6 ms |
| Last time of a lift done 150 times | not measured | 0.5 ms |
| Food search with 300 own foods | 3.3 ms | not changed |

**Tests:** `getSessionPRCounts` equals `getSessionPRCount` for every session of a mixed history (ties, warm-ups, deleted,
all tracking types).

---

## Batch 2: Backup and settings

### Task 8: Backups that cover everything (M, complex)

**Files:** modify `services/backup.ts`, `BackupReminder.tsx`, `BackupSection.tsx`, `FoodScreen.tsx`, `app/_layout.tsx`,
`packages/shared/src/backup.ts`; test `backup.test.ts` (both packages).

**Interfaces:** `backupsToDelete(names: string[], keepDays = 14, keepMonths = 12): string[]` (shared, pure) ·
`hasUnsavedChanges(since: number | null): Promise<boolean>` (any synced row newer than the last backup).

**Rules**
- Runs after a finished workout (as today), and once a day when the app opens or comes back **if something changed**. Never during a workout.
- Keeps the newest 14 daily files plus the newest file of each of the last 12 months. Only touches files named `gymlog-backup-YYYY-MM-DD.json`.
- The reminder counts workouts, food and weigh-ins, and shows on Workout and Food: "Only on this phone. No recent backup."
- Text under the switch: "Once a day, when something changed."

**Tests:** 60 daily files → 14 + the older months' newest · other files are never listed · no change → no new file · a food
entry alone triggers a backup and the reminder · old files are deleted only after the new one is written.

**Security:** backups are readable text with health data, as today. Encryption stays in the store plan.

### Task 9: Food and weight in the spreadsheet export (S, standard)

**Files:** modify `packages/shared/src/backup.ts`, `services/backup.ts`, `BackupSection.tsx`.

**Interfaces:** `buildFoodCsv(tables): string` with Date, Meal, Food, Amount, Unit, Grams, Calories, Protein (g), Carbs
(g), Fat (g), Fibre (g), Sugars (g), Saturated fat (g), Salt (g) · `buildWeightCsv(tables): string` with Date, Weight (kg).

**Rules:** "Export spreadsheet" asks: Workouts · Food diary · Body weight. Unknown values stay empty, not 0.
**Security:** food names come from the internet, so text cells starting with `=`, `+`, `-`, `@`, tab or return get a
leading `'`. That stops a spreadsheet from running them. Applied to all three exports.

**Tests:** header and one row each · unknown fat is empty · `=HYPERLINK(...)` becomes text · a −20 weight stays a number.

### Task 10: "What's new" in the update check (S, simple)

**Files:** modify `services/appUpdate.ts`, `components/UpdateRow.tsx`, `docs/release-apk.md`; test `appUpdate.test.ts`.

**Interfaces:** `AvailableUpdate.notes: string | null` = the release text without markdown signs, at most 800 characters.

**Rules:** shown as plain text above "Download". No text → row as today. Links are never tappable. `release-apk.md`:
write 2–5 short lines for users.

**Tests:** headings, bullets and links are cleaned · empty body → null · long text is cut at a word.

### Task 11: Project address in food lookups (S, simple) *(waits for Daniel)*

**Files:** modify `services/openFoodFacts.ts` (`CONTACT`), its test.

**Why:** a personal address is sent with every lookup and ships in the app. Open Food Facts asks for *a* contact, so a
project address is enough.

---

## Batch 3: Food and body

### Task 12: Same as yesterday, recipes up front (S, standard)

**Files:** create `components/food/SameAsYesterdayRow.tsx`; modify `repositories/food.ts`, `FoodScreen.tsx`,
`AddFoodScreen.tsx`; test `food.test.ts`.

**Interfaces:** `mealOn(localDate: string, meal: Meal): Promise<{ ids: string[]; names: string; kcal: number } | null>`.

**Rules:** in an **empty** meal whose day before has entries: "Same as yesterday · Oats, milk, banana · 579 kcal" with a
green +. Copies through `copyEntries` (leftovers become plain entries) with Undo. "Yesterday" is the day before the one
shown. Add food, before typing: section "My recipes" after Saved meals, first 5 A–Z, then "All recipes".

**Tests:** null when the day before is empty · copy lands on the shown day · Undo removes exactly those entries.

### Task 13: Recipe amounts (S, standard)

**Files:** modify `RecipeEditorScreen.tsx`, `RecipeLogSheet.tsx`, `repositories/recipes.ts`; test `recipes.test.ts`.

**Interfaces:** `lastCookedWeight(recipeId: string): Promise<number | null>` (newest batch).

**Rules:** tap an ingredient → `PortionSheet` (edit, grams only) → new amount, same place in the list. "Cooked weight"
stays empty but shows "Raw 1,250 g · last time 1,150 g"; tapping "last time" fills it in.

**Tests:** newest batch wins · none → null · changing an amount leaves past diary days alone.

### Task 14: Saved meal amounts (S, standard)

**Files:** modify `repositories/food.ts`, `MyFoodsScreen.tsx`; test `food.test.ts`.

**Interfaces:** `updateSavedMeal(id, { name: string; items: { index: number; servings: number }[] })` replaces `keepItems`.

**Rules:** tap a food in the meal editor → amount in its own serving. Unticking still removes it. At least one stays.

**Tests:** 2 → 3 eggs changes grams and totals · dropped items go · logged entries don't change.

### Task 15: Torch for scanning (S, standard)

**Files:** create `components/food/BarcodeCamera.tsx` (camera, permission, torch; `onCode(code: string, short?: string)`),
taken from `BarcodeScanScreen.tsx`; modify `BarcodeScanScreen.tsx`, `LabelScanScreen.tsx`.

**Rules:** round button on the picture, "Turn torch on" / "off". Off again when the screen closes.

### Task 16: Barcode and online search for ingredients (M, standard; after 15)

**Files:** modify `components/food/IngredientPickerSheet.tsx`; create `services/pickOnlineFood.ts`.

**Interfaces:** `ensureFood(p: OffProduct): Promise<LocalFoodHit | null>`: the saved food with that barcode, else saves a
**complete** product as "My food"; null when values are missing.

**Rules:** **Scan** next to search; "Search online" under the results, only when tapped. Incomplete: "Some values are
missing. Create it under Food → Create." Offline: "You're offline."

**Tests:** known barcode makes no second food · complete one is saved once · incomplete one isn't saved.

### Task 17: Weight for another day (S, standard)

**Files:** modify `components/body/BodySheets.tsx`, `BodyScreen.tsx`, `repositories/body.ts`; test `body.test.ts`.

**Interfaces:** `logWeight(kg, localDate)` stores a past day at 12:00 · `updateWeight(id, { kg: number; localDate: string })`.

**Rules:** row "Today ▾" opens the calendar; no future days. Also when editing a weigh-in. Targets of past days never change.

**Tests:** a weigh-in 3 days back counts in the 7-day average · one from last month doesn't change today's average.

### Task 18: 6-month and 1-year weight charts (S, standard)

**Files:** modify `BodyScreen.tsx`, `WeightTrendChart.tsx`.

**Rules:** 8 weeks · 6 months · 1 year. The query goes by date, not "last 100". From 6 months on, dots are smaller and the
labels show months. "In 4 weeks" and the goal line stay as they are.

---

## Batch 4: Exercises and routines

### Task 19: Find any exercise (S, standard)

**Files:** create `apps/mobile/src/db/search.ts` (move `normaliseQuery`, `matchesWords` from `builtinFoods.ts`),
`packages/shared/src/exerciseAliases.ts`; modify `ExerciseSelector.tsx`; tests in both packages.

**Interfaces:** `EXERCISE_ALIASES: Record<string, readonly string[]>` · `searchExercises<T extends { id: string; name: string;
primary_muscle: string; equipment: string }>(list: T[], query: string): T[]`.

**Rules:** all words, any order, over name + nicknames + muscle + equipment. "db" = dumbbell, "bb" = barbell. Names that
start with the query come first, then A–Z. "Create …" shows only when nothing matches. Nicknames: RDL, OHP, military
press, skullcrusher, pec fly, lat pull, chins, bench.

**Tests:** "dumbbell curl", "curl dumbbell" and "db curl" find Bicep Curl (Dumbbell) · "rdl" · "ohp" · accents · every
alias id exists.

### Task 20: 25 more exercises (M, standard) *(all 25 approved 2026-12-24, built)*

**Files:** modify `packages/shared/src/{exercises,formGuides,warmups}.ts`, `scripts/build-exercise-images.py` (then run
it), `docs/exercise-assets.md`.

| Ids | Exercises |
|---|---|
| 47–56, basics | Bench Press (Dumbbell) · Bent Over Row (Dumbbell) · Walking Lunge (Dumbbell) · Bulgarian Split Squat (Dumbbell) · Front Squat (Barbell) · Seated Leg Curl (Machine) · Face Pull (Cable) · Chin Up · Shrug (Dumbbell) · Assisted Pull Up (Machine) |
| 57–64, gym | Goblet Squat (Dumbbell) · Chest Press (Machine) · Seated Row (Machine) · Romanian Deadlift (Dumbbell) · Overhead Triceps Extension (Cable) · Preacher Curl (EZ Bar) · Hip Abduction (Machine) · Hip Adduction (Machine) |
| 65–71, more | Seated Calf Raise (Machine) · Cable Crunch (Cable) · Back Extension · Bodyweight Squat · Glute Bridge · Row (Resistance Band) · Side Plank |

**Rules:** Chin Up = bodyweight + weight, Assisted Pull Up = assisted, Side Plank = time, Back Extension / Bodyweight
Squat / Glute Bridge / Row (Resistance Band) = reps. Each gets 4–5 steps and 3 mistakes in the style of the existing
guides. Missing pictures show the placeholder and are listed in `exercise-assets.md`. Pictures only from RepDB.
A custom exercise with the same name stays; the app never merges them.

**Tests:** the existing "every exercise has a guide" test · unique ids and names · tracking types as above.

### Task 21: Plan presets and routine notes (S, standard)

**Files:** modify `packages/shared/src/{plans,tables,templates}.ts`, `repositories/workouts.ts`, `RoutineBuilderScreen.tsx`.

**Interfaces:** `TemplateExercise.notes: string | null` (max 500, default null; inside the JSON column, so no migration).

**Rules**
- Presets: Upper / Lower (`upper_a`, `lower_a`, `upper_b`, `lower_b`), Full body (`full_a`, `full_b`), Push / Pull / Legs
  (`push`, `pull`, `legs`). Reusing `push` and `pull` keeps linked routines when you switch from Push / Pull / Cardio.
- "Add note" per exercise in the editor. Starting the routine puts it in the workout's note; without one, task 2's "Last time" shows.
- "Save as routine" keeps the notes written in the workout.

**Tests:** switching to Push / Pull / Legs unlinks only cardio · note arrives in the workout · an old routine and an old
backup without `notes` still load.

---

## Batch 5: History

### Task 22: Change a workout's date (M, complex)

**Files:** modify `repositories/workouts.ts`, `WorkoutDetailsSheet.tsx`, `WorkoutDetailScreen.tsx`; test `history.test.ts`.

**Interfaces:** `moveSession(id: string, start_time: number): Promise<void>` shifts start, end and every set's
`completed_at` by the same amount in one save.

**Rules:** "Date" (calendar) and "Start time" (hours, minutes) in Workout details. The length stays. Nothing in the
future. PRs, weeks and the plan's next day follow by themselves, because all are worked out from these times.

**Tests:** moved before another workout → the PR badge moves to the later one · across the October clock change the length
stays 60 min · future is refused · the plan's next day follows.

### Task 23: Log a past workout (M, standard; after 1 and 22)

**Files:** create `components/PastWorkoutSheet.tsx`; modify `repositories/workouts.ts`, `HistoryScreen.tsx`,
`WorkoutDetailScreen.tsx`.

**Interfaces:** `createPastSession(o: { templateId: string | null; title: string | null; start_time: number; end_time: number }): Promise<string>`.

**Rules:** History → **+** → day, start time, minutes, routine or empty → opens the workout in edit mode. Numbers come from
the last workout **before that day**. Leaving with nothing ticked asks "Discard this workout?". A running workout isn't touched.

**Tests:** numbers come from before the date · an older workout doesn't move the plan · it lands in the right week.

### Task 24: Search History (S, standard)

**Files:** modify `repositories/stats.ts`, `HistoryScreen.tsx`; test `stats.test.ts`.

**Interfaces:** `historyPageSql(filtered: boolean)`; the filter binds one `%text%` twice (workout title, exercise name).

**Rules:** a search button opens a box: "Workout or exercise". Weeks stay as headings. Nothing found: "No workouts match."
Closing it shows everything again.

---

## Batch 6: Progress *(built 2026-12-24 in today's look)*

### Task 25: A page for each exercise (M, complex; roadmap 3.1)

**Files:** create `app/exercise/[id].tsx`, `screens/ExerciseScreen.tsx`, `components/LineChart.tsx`,
`repositories/exerciseHistory.ts`, `apps/mobile/test/exerciseHistory.test.ts`.

**Interfaces:** `exerciseSessions(id: string): Promise<ExerciseSession[]>` (one row per finished workout: `session_id`,
`start_time`, and the best value per record kind) · `exerciseBests(id: string): Promise<PersonalBests & { dates: Partial<Record<PRKind, number>> }>`.

**Rules:** chart (3 months · 1 year · all), records with dates, every past workout (tap opens it), form guide. The chart
follows the logging type: est. 1RM / heaviest / volume, or reps, time, distance and pace. Less assistance counts as
better. Opens from Stats rows, the workout card's title and past workouts. One workout: no line, just the value.

**Tests:** best values equal `setMetrics()` for all six types · warm-ups, deleted and open workouts are left out.

### Task 26: Weekly sets per muscle (M, standard; light 3.4)

**Files:** modify `packages/shared/src/trainingStats.ts`, `repositories/stats.ts`, `AnalyticsScreen.tsx`.

**Interfaces:** `muscleWeeks(rows: { start_time: number; muscle: MuscleGroup; sets: number; seconds: number }[], todayKey: string, weeks: number): Record<MuscleGroup, number[]>`.

**Rules:** ticked, non-warm-up sets by main muscle, last 4 full weeks and this week. Cardio shows minutes. Marks at 4
(minimum) and 10 (building muscle), with an ⓘ saying where they come from. Main muscle only, and the page says so.

### Task 27: Finish screen (M, complex; after 1 and 25)

**Files:** create `components/WorkoutSummary.tsx`, `packages/shared/src/compare.ts`, `repositories/summary.ts`; modify
`activeWorkoutStore.ts`, `ActiveWorkoutScreen.tsx`.

**Interfaces:** `compareExercise(now: PreviousSet[], before: PreviousSet[], type: TrackingType): { kind: 'up' | 'same' | 'down' | 'new'; metric: PRKind; delta: number }` ·
`sessionSummary(sessionId: string): Promise<{ prs: { exercise: string; kinds: PRKind[] }[]; changes: { exercise: string; result: ReturnType<typeof compareExercise> }[] }>`.

**Rules:** shown after the workout is **saved**, so closing it loses nothing. PRs first, then each exercise against last
time ("+2.5 kg", "+2 reps", "same", "first time"). "Down" is grey, never red. Optional "Log today's weight" when there is
none today. "Save as routine?" comes after it.

**Tests:** heavier → up · same weight, more reps → up in est. 1RM · less assistance → up · no earlier workout → new.

### Task 28: "Try a heavier weight" (M, complex; light 4.1 + 4.2; after 1)

**Files:** create `packages/shared/src/progression.ts` + test, `components/TryHeavierChip.tsx`; modify
`packages/shared/src/settings.ts`, `ExerciseFocusCard.tsx`, `SettingsScreen.tsx`.

**Interfaces**
- `defaultStepKg(equipment: Equipment, unit: UnitSystem): number`: metric barbell, machine, cable, other 2.5, dumbbell 2; imperial 5 lb for all.
- `suggestLoad(p: { type: TrackingType; repTarget: number | null; last: PreviousSet[]; stepKg: number }): { weight_kg: number; sets: number; reps: number; from_kg: number } | null`.
- Settings `exercise_step_kg: Record<string, number>` (0.25–20, default `{}`).

**Rules:** only weight × reps and bodyweight + weight. `repTarget` = top of the range, or the fixed reps. Every working
set last time must have the same weight and reach the target. If the step is more than 5% of the weight, one extra rep is
needed. Chip: "Try 62.5 kg: you did 3 × 12 at 60 kg" with **Use** (changes unticked working sets only) and ×. The chip
opens "Step for this exercise". Never applied by itself.

**Tests:** 3 × 12 at 60 with 8–12 → 62.5 · one set of 11 → none · mixed weights → none · 10 kg dumbbell needs 13 reps →
12 kg · plain bodyweight needs one extra rep → +2.5 kg · 135 lb → 140 lb, text in lb · no target → none · warm-ups are ignored.

### Task 29: Running bar, routine preview, contrast (S each, standard)

**Files:** create `components/WorkoutBar.tsx`, `components/RoutinePreviewSheet.tsx`; modify `app/(tabs)/_layout.tsx`,
`ActiveWorkoutScreen.tsx`, `tailwind.config.js`, `src/theme.ts`.

**Rules:** on every other tab while a workout runs: "Push A · 32:14" or "Rest 1:14"; tap goes back. On the Workout tab a
routine's ▶ starts at once; tapping the row shows exercises, sets and **Start**. Small grey text reaches 4.5:1 on its real
background (`ink.faint` today is about 4:1); add a test that works out the contrast from the tokens.

---

## Batch 7: New users and targets *(built 2026-12-24 in today's look)*

### Task 30: First launch (M, standard)

**Files:** create `app/welcome.tsx`, `screens/WelcomeScreen.tsx`; modify `app/_layout.tsx`, `packages/shared/src/settings.ts`,
`services/notifications.ts`, `restTimerStore.ts`.

**Interfaces:** settings `onboarded_at: number | null` · `isNewUser(): Promise<boolean>` (not onboarded, and no workout,
routine, food entry or weigh-in) · `ensureNotificationPermission(): Promise<boolean>`.

**Rules:** kg or lb → "Make me a plan" · "I'll build my own" · "I have a backup". Every page can be skipped and nothing asks
twice. Notifications are asked when the **first rest timer starts**, after one line saying why. Refused: the timer still
works, and Settings says how to turn alerts on.

**Tests:** empty database → true · one routine, one food entry or a restored backup → false.

### Task 31: Plan generator (L, complex; after 20, 21, 30)

**Spec:** [2026-12-24-plan-generator-design.md](../specs/2026-12-24-plan-generator-design.md). It holds the rules, the
exact safety text, the types and the files.

- [ ] **Rules:** `planGenerator.ts` + test. For **every** allowed combination of answers: legs, push and pull get 4–20
  sets a week · no exercise twice in a day · every id exists and fits the equipment · it fits the time, or only the
  "always" part is left · same answers give the same plan.
- [ ] **Save:** `saveGeneratedPlan` + test. Routines linked to new days · an existing plan is replaced only after a yes ·
  a failed save changes nothing · weights are empty · the notice is in each routine's notes.
- [ ] **Screens:** safety check, questions, review (swap, remove), entry points. The wording is exactly the spec's.
- [ ] **Safety test:** the generator can't be reached without the check, "One of these applies" doesn't lead to a plan
  without the GP answer, and only the date is stored.

### Task 32: Real maintenance calories (M, complex)

**Files:** create `packages/shared/src/maintenance.ts` + test; modify `targets.ts`, `repositories/body.ts`, `BodyScreen.tsx`.

**Interfaces:** `estimateMaintenance(p: { days: { local_date: string; kcal: number }[]; weighIns: { local_date: string; value: number }[]; todayKey: string; formulaKcal: number }): { kcal: number; avgKcal: number; kgPerWeek: number } | { missing: 'days' | 'weighIns' | 'unlikely' }` ·
`NutritionSettings.maintenance_kcal: number | null` (default null).

**Rules**
- Last 28 days, without today. Needs 21 fully logged days and 8 weigh-ins over at least 21 days. "Fully logged" = at least 800 kcal and at least 60% of that person's middle day.
- Maintenance = average eaten − weight change per day × 7,700 kcal. The change is the straight line through the weigh-ins. Rounded to 10.
- More than 40% above or 30% below the formula → hidden ("unlikely"): most likely days weren't fully logged.
- Text: "You ate about 2,400 and lost 0.3 kg a week. Your maintenance is about 2,730." **Use this** · **Not now**. Never
  changes targets by itself. The minimum calories stay in force. "Back to the formula" undoes it.

**Tests:** 2,400 and −0.3 kg a week → 2,730 · 20 days → missing days · 7 weigh-ins → missing weigh-ins · half-logged days
don't count · result under the minimum → the target stays at the minimum.

---

## Not in this plan

- **Store work:** new app id, own signing key, privacy policy, removing the updater. Separate plan (see the app review, part 3).
- **The 8 behaviour questions** in the app review, part 4. Number 1 is answered (task 3).
- **Rejected by the review:** all meals on one screen, opening a meal by time of day, showing fibre / sugar / salt,
  adding exercise calories to food, automatic update checks, accounts and sync, AI coach or food photos, Strong / Hevy import for now.
- **`ROADMAP.md`:** updated at the end of batch 1: header date, "Training split" ticked once Daniel confirms it on the phone, links to this plan.

---

## Phone checklist (batches 1–5)

Before installing: Settings → Backup & data → **Share backup file**. Then install with `npm run phone`.

**Workout**
- [ ] Start a routine you have done before: the boxes hold last time's numbers. Turn on "Keep fixed numbers" in the
  routine: they hold the routine's own.
- [ ] An exercise with a note last time shows "Last time: …". **Keep** puts it in this workout.
- [ ] Tap Finish with nothing ticked: it offers to discard, and nothing appears in History.
- [ ] Delete a set, tap **Undo**: the set is back in its place.
- [ ] Tick a set, wait over an hour, tap Finish: "End at" is chosen and the length in History is right.
- [ ] TalkBack on: each box says what it is, such as "Weight, set 2".
- [ ] Interval timer, rest timer and the lock-screen workout still work as before.

**Backup**
- [ ] Turn on automatic backups, finish a workout, then close and reopen the app: a new file is in the folder. Reopen
  again the same day: no second file.
- [ ] Export food and body weight. Both open in a spreadsheet with the right numbers.
- [ ] Restore the backup you made before installing: nothing is lost or doubled. A new automatic backup is written the
  next time you open the app.

**Food and body**
- [ ] An empty meal shows "Same as yesterday". Tap it, then **Undo**.
- [ ] Change an amount in a recipe and in a saved meal. Past days stay the same.
- [ ] Scan a barcode in the dark with the torch, from Food and from a recipe's "Add ingredient".
- [ ] Log a weight for last week. The 8-week, 6-month and 1-year charts open quickly.

**Exercises and routines**
- [ ] Search "db curl", "rdl" and "ohp" in the exercise list.
- [ ] Open the form guide of a few new exercises: tips and picture are right. Log an Assisted Pull Up: the box says
  "−kg" (the help you get).
- [ ] Add a note to an exercise in a routine, start it: the note is there.
- [ ] Start a routine with a note, swap that exercise for another one: the note is gone. Swap back: it returns.
- [ ] Settings → Training plan: the new plans are listed. **Don't confirm a change if you want to keep your plan:**
  switching unlinks routines whose day isn't in the new plan (the app says how many first), and going back does not
  link them again.

**History**
- [ ] Move a workout to another day. The list, the week dots and the PR badges follow.
- [ ] Log a past workout with **+**. Leave one empty: it offers to discard.
- [ ] Search for an exercise name.

## Phone checklist (batches 6–7)

Make a backup first (Settings → Backup & data → **Share backup file**).

**Opening the app**
- [ ] It opens on the Workout tab as always. The welcome pages must **not** show for you: you already have data.
- [ ] Your workouts, food, weight, plan and settings are all still there.

**Progress**
- [ ] Tap an exercise name in a workout, in History or under Stats → Strength: chart, records with dates, every workout.
- [ ] Stats → Sets per muscle: the numbers look right for your last weeks. The info button says where 4 and 10 come from.
- [ ] Do every set of an exercise at the top of its rep range. Next time it says "Try … kg". **Use** changes the boxes, ×
  hides it, tapping the text changes the step.
- [ ] Finish a workout: the summary shows records and each exercise against last time.
- [ ] While a workout runs, go to Food: the bar shows the time or the rest, and tapping it goes back.
- [ ] Workout tab: tap a routine to see what is in it; ▶ starts it at once.

**Plan generator**
- [ ] Routines → New → Generate a plan. "One of these applies" does not lead to a plan unless you say your GP agrees.
- [ ] Look at the plan as if you were new: does it make sense for your gym? Swap and remove an exercise.
- [ ] **Save plan replaces your training plan.** It asks first. Your routines stay, but lose their plan day. Only save
  it if you want that.

**Calories**
- [ ] History → Body: with 3 weeks of food and weigh-ins it offers your measured maintenance. **Use this** changes the
  targets, "Back to the formula" undoes it.

**A new user** (on a phone without the app, such as a friend's)
- [ ] Welcome pages, kg or lb, then each of the three choices. The first rest timer asks once about alerts.
