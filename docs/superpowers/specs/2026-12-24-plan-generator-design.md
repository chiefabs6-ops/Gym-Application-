# Plan generator: design

Status: built 2026-12-24 (Daniel's go for batches 6–7). Details that differ from the draft are in section 8.

## 1. What it does

The user says what they want ("full body, 3 days, gym, 45 minutes") and the app builds a starter plan: a few routines
linked to the training plan, ready to start. The user sees that it was **generated**, why each exercise is there, that
it may need adjusting, and the safety advice.

- It is a set of **fixed rules in the app**, not AI. Same answers, same plan. It works offline and sends nothing.
- The rules come from the sources in section 7, read on 2026-12-24. The app does not search the web itself.
- For adults (18+) without health problems that need medical advice first. It is not rehab and not medical advice.

Success: someone new answers six questions, reads the safety page, and starts a sensible first workout. Everyone can
change every part of the plan afterwards with the normal routine editor.

## 2. Where it is

- First launch: "Make me a plan" (improvements plan, task 30).
- Settings → Training plan → **Generate a plan**. Routines tab → New → **Generate a plan**.

## 3. Flow

1. **Safety check** (section 5). Must be passed once. Asked again after 12 months.
2. **Six questions**, one page, all with a default:

| Question | Choices | Default |
|---|---|---|
| Plan type | Full body · Upper / Lower · Push / Pull / Legs · Not sure | Not sure = Full body |
| Days a week | Full body 2 or 3 · Upper / Lower 4 · Push / Pull / Legs 3 or 6 | the lowest |
| Experience | New (under 6 months) · Some | New |
| Goal | General fitness · Build muscle · Get stronger | General fitness |
| Equipment | Full gym · Dumbbells and a bench · No equipment (bodyweight and a band) | Full gym |
| Time | 30 · 45 · 60 minutes | 45 |

   Push / Pull / Legs with 3 days shows: "Each muscle is trained once a week. Full body trains everything twice."
3. **Review page**: each day with its exercises, sets, reps, rest and a one-line reason. Swap or remove any exercise.
   The notice from section 5 stays at the top. Buttons: **Save plan** · **Change answers**.
4. **Save**: routines are created in the folder "Generated plan", linked to the plan's days. A plan the user already
   has is replaced only after a confirmation; existing routines are kept, only unlinked.

## 4. Rules

"Source" says where a rule comes from. "Our choice" = a sensible value where the sources give a range or nothing.

| Rule | Value | Source |
|---|---|---|
| Train every major muscle group | at least 2 days a week | NHS; ACSM 2026 (secondary summary) |
| Rest between sessions for the same muscles | 48 hours. Tip shown: "Leave a day between workouts" | Harvard, Merck |
| Every plan contains | at least one leg press or squat, one pull and one push movement | Iversen 2021 |
| Weekly sets, per legs / push / pull | never under 4; never over 20 | 4: Iversen. 20: ACSM summary (gains level off at 18–20) |
| Sets per exercise | 3; new lifters on 3+ days: 2 | 2–3: ACSM summary, NASM |
| Reps, main lifts | general 8–12 · muscle 8–12 · strength 6–8 | inside 6–15 (Iversen) |
| Reps, small lifts | 10–15 | inside 6–15 (Iversen) |
| Rest between sets | main lifts 120 s, small lifts 90 s | our choice (sources: 1–2 min for beginners, 2–5 min in general) |
| Effort | "Stop with 2–3 good reps left. You don't need to go to failure." | ACSM summary |
| Order | biggest lifts first | ACSM summary |
| New lifters in a gym | machines and cables for the main lifts | Iversen: neither is better, machines feel safer |
| Starting weight | left **empty**. Tip: "Pick a weight you could lift about 15 times, and stop at the reps shown." | our choice; Better Health: start light |
| Getting heavier | only when every set reaches the top of the rep range (improvements plan, task 28) | Better Health: raise it once 12 reps are easy |
| Warm-up | 5 minutes easy movement, then a lighter set of the first lift | NHS (6 min), Better Health (5 min), Iversen |

### Exercises per slot (first match for the user's equipment and level)

| Slot | Gym, new | Gym, some | Dumbbells | No equipment |
|---|---|---|---|---|
| squat | Leg Press (Machine) | Squat (Barbell) | Goblet Squat (Dumbbell)* | Bodyweight Squat* |
| hinge | Romanian Deadlift (Dumbbell)* | Romanian Deadlift (Barbell) | Romanian Deadlift (Dumbbell)* | Glute Bridge* |
| single leg | Leg Extension (Machine) | Bulgarian Split Squat (Dumbbell)* | Walking Lunge (Dumbbell)* | – |
| leg curl | Seated Leg Curl (Machine)* | Lying Leg Curl (Machine) | – | – |
| push, flat | Chest Press (Machine)* | Bench Press (Barbell) | Bench Press (Dumbbell)* | Push Up |
| push, up | Shoulder Press (Machine) | Overhead Press (Barbell) | Shoulder Press (Dumbbell) | – |
| pull, row | Seated Row (Cable) | Bent Over Row (Barbell) | Bent Over Row (Dumbbell)* | Row (Resistance Band)* |
| pull, down | Lat Pulldown (Cable) | Lat Pulldown (Cable) | – | Band Pull-Apart |
| shoulders | Lateral Raise (Dumbbell) | Lateral Raise (Cable) | Lateral Raise (Dumbbell) | – |
| biceps | Bicep Curl (Cable) | Bicep Curl (Dumbbell) | Hammer Curl (Dumbbell) | – |
| triceps | Triceps Pushdown (Rope) | Triceps Pushdown (Straight Bar) | – | – |
| calves | Standing Calf Raise (Machine) | Standing Calf Raise (Machine) | – | – |
| core | Plank | Hanging Leg Raise | Plank | Side Plank* |

\* added by the improvements plan, task 20. The generator is built after it.

### Days (slots in order; the first group always stays, the rest is dropped from the end to fit the time)

| Plan | Day | Always | If there is time |
|---|---|---|---|
| Full body | A | squat · push flat · pull row | hinge · core · biceps |
| | B | hinge · push up (or push flat) · pull down (or pull row) | single leg · core · triceps |
| Upper / Lower | Upper A / B | push flat · pull row · push up · pull down (B starts with push up, pull down) | shoulders · biceps · triceps |
| | Lower A / B | squat · hinge (B starts with hinge) | leg curl · single leg · calves · core |
| Push / Pull / Legs | Push | push flat · push up | shoulders · triceps |
| | Pull | pull row · pull down | biceps · core |
| | Legs | squat · hinge | leg curl · single leg · calves |

A slot with "–" is skipped. Where that leaves legs, push or pull under 4 sets a week, the remaining exercise of that
group gets one more set until it reaches 4 (at most 5 sets per exercise).

**Time:** 5 minutes warm-up + for each set 45 seconds + its rest. "If there is time" slots are dropped until it fits.
If the "always" part alone is longer than the time chosen, it stays and the page says so ("About 38 minutes").

## 5. Safety text (exact wording)

**Safety check page**

> **Before you start**
> This plan is made for healthy adults. Talk to your GP first if any of these is true:
> - You are under 18
> - You have a heart condition, high blood pressure, diabetes, arthritis or another long-term condition
> - You get chest pain or pressure, dizziness, fainting or unusual breathlessness
> - You have an injury, or joint pain, or you had an operation recently
> - You are pregnant or had a baby recently
> - You have not exercised for a long time, or you are not sure exercise is safe for you

Buttons: **None of these apply** · **One of these applies**.
"One of these applies" shows: "Please talk to your GP or a physiotherapist before using a generated plan." with
**My GP says it's fine** · **I'm under 18** · **Back**. Under 18: the page says "The plan generator is for adults." and
offers only Back.

**Notice on the review page and in each generated routine's notes**

> The app generated this plan from general training advice. It doesn't know your health, your technique or your gym, so
> parts of it may not suit you. Change anything you like. If you are new to lifting, ask a qualified trainer to check
> your form.

**Tips shown before the first generated workout, and always under "Safety" in the plan**

> - Warm up for about 5 minutes, then do a light set first.
> - Start lighter than you think. Good form comes first.
> - Breathe out as you lift, in as you lower. Don't hold your breath.
> - Stop with 2–3 good reps left. Use a spotter or safety bars for heavy barbell lifts.
> - Leave a day between workouts. Don't train when you are ill.
> - Sore muscles for up to 3 days are normal. Sharp pain is not: stop that exercise.
> - **Stop and call 112 or 999 straight away** for chest pain or pressure, pain spreading to your arm, neck or jaw,
>   fainting, or bad breathlessness.
> - If pain or dizziness doesn't go away after you stop, talk to your GP.

**Privacy:** the app stores only the date the check was passed (`users.preferences.plan_safety_ok_at`). It never stores
which answer was given.

**PAR-Q+ is not used.** Copies of that questionnaire say it must be used whole and unchanged, and its terms for apps
could not be confirmed. The list above is our own, based on HSE, NHS and Better Health advice.

## 6. Technical shape

- `packages/shared/src/planGenerator.ts`, pure and tested:

```ts
export type Split = 'full_body' | 'upper_lower' | 'push_pull_legs';
export interface GeneratorInput {
  split: Split; days: 2 | 3 | 4 | 6; level: 'new' | 'some';
  goal: 'general' | 'muscle' | 'strength'; equipment: 'gym' | 'dumbbells' | 'none'; minutes: 30 | 45 | 60;
}
export interface GeneratedExercise { exercise_id: string; slot: Slot; sets: number; rep_min: number; rep_max: number; rest_seconds: number; duration_s: number | null; why: string }
export interface GeneratedDay { name: string; minutes: number; exercises: GeneratedExercise[] }
export interface GeneratedPlan { name: string; days: GeneratedDay[]; notes: string[] }
export function validDays(split: Split): readonly number[];
export function generatePlan(input: GeneratorInput): GeneratedPlan;
export function weeklySets(plan: GeneratedPlan, input: GeneratorInput): { legs: number; push: number; pull: number };
export function alternatives(slot: Slot, equipment: GeneratorInput['equipment']): string[]; // exercise ids for "Swap"
```

- `apps/mobile/src/db/repositories/plan.ts`: `saveGeneratedPlan(plan: GeneratedPlan): Promise<void>` creates the
  routines and sets the plan (`preset: null`, new day ids). If a routine can't be created, the plan is not changed.
- `apps/mobile/src/screens/PlanGeneratorScreen.tsx`, route `app/plan/generate.tsx`.
- Weights stay `null`. Plank and Side Plank use `duration_s` 30 instead of reps.
- No new table, no new permission, no new dependency.

## 7. Sources

| Source | Used for | How well it was checked |
|---|---|---|
| Iversen and others 2021, "No Time to Lift?", [PMC8449772](https://pmc.ncbi.nlm.nih.gov/articles/PMC8449772) | movements, sets, reps, machines | First quarter read word for word; the rest as a summary |
| ACSM 2026 position stand, via [Physiotutors](https://www.physiotutors.com/acsm-resistance-training-guidelines/) | frequency, sets, effort, order | **Second-hand.** The [original](https://journals.lww.com/acsm-msse/fulltext/2026/04000/american_college_of_sports_medicine_position.21.aspx) is paywalled and was not read |
| [NASM beginner article](https://www.nasm.org/resource-center/blog/training/beginner-fitness-routine) | 2–3 sets of 8–12 | Search summary only |
| [NHS adult guidelines](https://www.nhs.uk/live-well/exercise/exercise-guidelines/physical-activity-guidelines-for-adults-aged-19-to-64/), [warm-up](https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/), [exercise videos](https://www.nhs.uk/live-well/exercise/strength-and-flex-exercise-plan-how-to-videos/) | 2 days a week, warm-up, GP advice | Read |
| HSE [being active](https://www.hse.ie/living-well/exercise/being-active-health-condition/being-active/), [exercise videos](https://www.hse.ie/living-well/exercise/exercise-at-home/exercise-videos/), [heart attack](https://www.hse.ie/conditions/heart-attack/) | GP advice, warning signs, 112 / 999 | Read |
| [Better Health Victoria](https://www.betterhealth.vic.gov.au/health/HealthyLiving/resistance-training-preventing-injury) | light start, breathing, form | Read; the page is from 2015 |
| [Harvard Health](https://www.harvardhealth.org/staying-healthy/8-tips-for-safe-and-effective-strength-training), [Merck Manual](https://www.merckmanuals.com/home/fundamentals/exercise-and-fitness/exercising-safely) | 48 hours, soreness or injury, breathing | Read |

**Before strangers use it:** a qualified trainer should check sections 4 and 5, and someone should read the original ACSM
paper.

## 8. Details settled while building

- **Under 18:** the button **I'm under 18** was added to section 5. If the body details already hold a birth date under
  18, the adults-only page opens straight away.
- **Strength reps (6–8)** are only used where there is a weight to choose. Lifts without one (push-ups, band rows) keep 8–12.
- **More than 20 sets a week** can come up for legs with 60 minutes and 4 or 6 days: the extra leg lifts then get 2 sets.
- **4 or 6 days a week** can't have "a day between workouts". The review page says that some workouts are back to back,
  that they train different muscles, and to rest when needed. The safety tips keep their agreed wording.
- **No equipment with Push / Pull / Legs** gives very short days (one push). The review page says so and points to Full body.
- **Front Squat** is only offered as a swap, never picked by itself.
- The tips open over the first workout started from a generated routine, once (`plan_tips_seen_at`).
