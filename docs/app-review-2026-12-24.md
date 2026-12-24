# App review, 24 December 2026

Four parts: bugs fixed, ideas to improve the app, what is missing before the store, and a phone test list.
Picture of every screen: `docs/design/all-screens-2026-12-24.jpg`.

## 1. Bugs fixed (not committed yet)

Checks: typecheck clean, 153 shared tests and 199 mobile tests pass. An independent review found two mistakes in the
fixes; both are corrected. Nothing has been tried on a phone.

**Data safety**
- Two saves at the same moment could undo each other (for example during a restore or while the food list loads).
- A backup could hold sets without their workout. A failed automatic backup could leave an empty file.
- One damaged line hid the whole crash log.
- The lock-screen Kotlin code was hidden from git, so a fresh clone could not build it.

**During a workout**
- Lock screen: wrong or stale numbers, and "previous" values that didn't match the app.
- Rest timer: two quick +30s taps counted once, and a skipped rest could still beep.
- Stopwatch: ticking a set lost the measured time, or stopped another set's watch.
- Numbers too big to save were dropped without a message.
- Swapping or removing an exercise left its interval timer running.
- More than 10 plate profiles wiped all of them.

**Routines, plan, history**
- Starting a routine dropped an unsaved "New workout" without asking.
- Switching plan dropped days you had edited without asking.
- Typed numbers jumped to another exercise when rows moved.
- Editing an old workout gave PRs in the wrong order, and PR badges didn't refresh.
- "Repeat workout" opened a second set of tabs.

**Food and body**
- One bad target wiped all your nutrition settings. Macros didn't always add up to the calories.
- Editing calories did nothing when all three macros were hand-edited.
- Choosing "Yesterday" after midnight stayed on yesterday the next day.
- Own foods with accents (smietana / śmietana) weren't found.
- Amounts over 1,000 g could not be saved.
- Picking an online food you already had made a second copy.
- "Save as meal" put back foods you had unticked.
- The label reader took the "reference intake" line as the food's calories.
- Closing a scan screen too early replaced the screen under it.
- A batch with 0 g left stayed in Leftovers.

**You will notice these changes**
- New calories typed over three edited macros clear those macros.
- Swiping away "Recalculate targets?" counts as "Keep mine" for 30 days.
- Deleted foods leave Recent and Frequent.
- Leaving a plan you edited asks first.

**Left alone:** server and sync bugs (parked). They are listed in `docs/server-and-sync.md`. 17 foods show no fibre
because the build script misses one fibre code.

## 2. Ways to improve the app

Size: S = small, M = medium.

| # | Idea | Why | Size |
|---|---|---|---|
| 1 | Routines start with your last numbers, not the saved ones | No retyping when you get stronger | M |
| 2 | Exercise notes come back next time (seat height, grip) | Today every workout starts with an empty note | S |
| 3 | Finish screen shows PRs and "better than last time" | A reward at the end | S–M |
| 4 | A page for each exercise: chart, records, history | Stats rows can't be tapped today (roadmap 3.1) | M |
| 5 | "Try 62.5 kg: you did 3×12 at 60" | Uses the rep ranges you already save (roadmap 4.1, 4.2) | M |
| 6 | Backup reminders count food and weight too | Someone who only logs food is never warned | S |
| 7 | Exercise search in any word order; 20–30 more exercises | "dumbbell curl" finds nothing today | S + M |
| 8 | Friendlier first launch: units, starter plans | The app opens on an almost empty page | M |
| 9 | "Same as yesterday" for meals; recipes shown before typing | Fewer taps | S |
| 10 | "End at 18:42" for a forgotten workout; log a past workout | Honest history | S + M |
| 11 | Weekly sets per muscle | See what you undertrain | M |
| 12 | Real maintenance calories from your own data | Better targets; needs well-logged weeks | M |

Suggested first three: 1, 2 and 3.

Smaller polish: Undo for "Delete set"; a "workout running" sign on other tabs; a torch for scanning; log weight for
another day; food and weight in the spreadsheet export; labels for screen readers; bigger contrast on small grey text.

## 3. Missing before Google Play

The app can't go on Play yet. Google's 14-day test plus two reviews means about 3–4 weeks of waiting on top of the work.

**Must do**
1. **New package id.** `com.gymlog.app` is already used by another app on Play. It can't change after launch.
2. **Own signing key, and an AAB file.** Releases use the public test key today. Anyone could build a fake update that a
   friend's phone accepts. A new key means everyone backs up, installs the new app and restores once. Do 1 and 2 together.
3. **Remove "Check for update" from the Play version.** Play doesn't allow apps to update themselves.
4. **Alarm permission.** Drop `USE_EXACT_ALARM`, keep the one the user switches on, and add a short prompt.
5. **Privacy policy** on a public web page, linked in the app.
6. **Data safety form.** Food searches and barcodes go to Open Food Facts; Google's label reader sends device info.
7. **Health form and a "not medical advice" note** near the calorie targets.
8. **Developer account:** US$25, ID check, then 12 testers for 14 days in a row.
9. **Store listing:** 512 px icon, 1024×500 banner, screenshots, texts, contact email, content rating, target age.
10. **Code shrinking (R8)** on before 15 February 2027, then a full retest.

**Should do before strangers use it:** warn clearly that a new phone starts empty (or include the database in Android's
backup); minimum age and safety notes for targets; credits as real links (a licence condition); proof of where the app
icon came from; a support contact; ask for notifications when the first rest starts.

**Already fine:** Android 16 target, 64-bit, no ads or tracking, exercise pictures and food data allowed with credit.

**Apple:** much more work. Needs a Mac or cloud build, US$99 a year, an iPhone version of the lock screen and
notifications, and a full test. Do Play first.

**Order:** decisions → id, key, AAB, updater, alarm, R8 → privacy, notes, links → phone test → Play forms → 14-day
test → review.

Not confirmed: whether a personal account is enough for a fitness app (ask Play support before paying), and trademark
registers for the name "Gym Log".

## 4. Questions only Daniel can answer

**Store:** app name and new id; free forever or paid later (paid shows your address); keep the GitHub version; minimum
age; contact email; where the icon came from.

**How the app should behave**
1. ~~Finishing with nothing ticked saves an empty workout and counts the plan day as done.~~ Answered: offer to discard.
2. Should unticking a set stop its rest timer?
3. Finishing in the middle of a timed set drops that set. Keep the part you did?
4. Starting a second stopwatch throws away the first. Ask first?
5. Weights show one decimal (61.25 shows as 61.3). Show two?
6. Editing a ticked set into a record shows no PR badge during the workout. Should it?
7. One ingredient with an unknown macro makes that macro unknown for the whole recipe. Or count it as 0 with a mark?
8. Fixing a wrong food doesn't fix saved meals and recipes that use it. Should it?

## 5. Phone test list

Install with `npm run phone`. Make a backup first.

1. Workout: tick sets, tap +30s twice fast, skip a rest. No beep after a skip.
2. Lock the phone: log a set there, then with "Complete set" on the notification.
3. Lock screen: type 10250 as weight. "Too big" shows and Done stays off.
4. Plank: start the stopwatch, tick the set. The measured time is saved.
5. Build a "New workout" with one exercise, then start a routine. It asks first.
6. History: open an old workout, change a weight, check the PR badge. Tap Repeat; you land on Workout.
7. Food after midnight: choose "Yesterday". Next morning it shows today.
8. Food: log 1,500 g of something. Search one of your own foods without accents.
9. Scan a barcode, then close the screen while it is looking up. Nothing jumps.
10. Turn camera permission off, then on in Android Settings, and come back. The camera works.
11. Body: set protein to 300 and carbs to 400. It refuses with a message.
12. Backup, then restore it. Nothing is lost.
