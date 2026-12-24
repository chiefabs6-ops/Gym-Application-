# Pack opening: phone test

Status: **built and on Daniel's phone** (24 Dec 2026), waiting for Daniel's verdict. The code (`labs/pack-opening`)
is not in git yet.

Measured on the phone (120 Hz): 99% of frames on time in 8 of 8 openings, slowest 20 to 33 ms. The whole test app is
39 MB; Skia is about 10 MB of that.

Changed while building:

- Tilt comes from Reanimated, which Gym Log already has, so `expo-sensors` was not needed. Two new libraries, not three.
- Daniel asked for a real anime booster look, so the wrapper was redrawn. It takes pictures named `pack-push.png` and so on.
- Reanimated's `entering` / `exiting` crashed the app on this React Native version. `src/Fade.tsx` is used instead. Keep that
  in mind for Gym Log.

Goal: feel the pack opening on a real phone before deciding on the card look for Gym Log.
Mockup: https://claude.ai/artifact/BDVXxyxNN3FGeWA5nvsV5Z#page-cards (phone "Opening the pack").

## Where it lives: a separate small app

A second app called **Pack Test** (`com.gymlog.packtest`), installed next to Gym Log.

Why not inside Gym Log yet:

- The shared code has a lot of unfinished work from other sessions, including a database change. Building it now would
  put all of that on the phone that holds the real workout history.
- The best effects need new libraries. In a test app we can try them without adding them to Gym Log.
- Removing it is a normal uninstall. Gym Log and its data are never touched.

The animation is written as one self-contained component (`PackOpening`) on the same Expo, React Native and Reanimated
versions as Gym Log, so it can be moved over as it is.

## What happens on screen

| Step | What you see | What you feel and hear |
|---|---|---|
| 1. Pick | Four packs to flick through; the table glows in the pack's colour | Light tick as each pack settles |
| 2. Lift | The pack rises to the middle and leans as you tilt the phone | Soft bump |
| 3. Tear | Drag along the top: the strip peels off under your finger and light spills out. Let go early and it closes again. A tap opens it for you | Buzz grows as it tears; rip sound |
| 4. Reveal | The wrapper drops, the cards fan out with a burst of sparks | Strong bump |
| 5. Deal | Cards fly to their places and turn over one by one; foil and gold shimmer as you tilt | Light tick and flick per card |
| 6. Start | Tap a card or the green button; the card flies to its place at the top of a stand-in workout screen | Firm bump |

With a tap, steps 2 to 5 take 3 seconds at most. A tap at any moment jumps to the dealt cards.

## Libraries (test app only)

| Library | For | Version for Expo 54 |
|---|---|---|
| `@shopify/react-native-skia` | Foil, light, sparks, the peeling edge | 2.2.12 |
| `react-native-gesture-handler` | The tear follows the finger without lag | ~2.28.0 |

Also three free fonts (Antonio, Instrument Sans, and Dela Gothic One for the pack; OFL licence). Sounds are made by our own script, as
the rest-timer beeps are, so there is nothing to license.

The test app has a **Foil: full / simple** switch. "Simple" uses only what Gym Log already has, so you can judge whether
the big library (Skia) is worth it. I also measure how much bigger it makes the app.

## Files

All new, in `labs/pack-opening/`. That folder is outside `apps/*` and `packages/*`, so Gym Log's packages and lock file
don't change. No Gym Log file is edited.

- `package.json`, `app.json`, `tsconfig.json`, `babel.config.js`, `.gitignore`: the test app
- `App.tsx`: pack picker, switches and the stand-in workout screen
- `src/PackOpening.tsx`: the animation, with `packs`, `pictures`, `size`, `onStart(pack, card)` and `after` (what comes up
  around the chosen card)
- `src/steps.ts`: which step may follow which, so a late touch or timer can't leave it stuck
- `src/Fade.tsx`, `src/StandIn.tsx`, `src/wrapper.ts`: safe fades, the stand-in workout screen, the front of the pack
- `src/Pack.tsx`, `src/Card.tsx`, `src/Sparks.tsx`, `src/Table.tsx`: what is drawn
- `src/layout.ts`, `src/timeline.ts` and their tests: card positions, timings, when a tear counts
- `src/feel.ts`: buzzes and sounds; `scripts/make-sounds.mjs` makes the sound files
- `src/sample.ts`: sample packs. Pictures made by the card script (`card-studio/out/pictures`) are used on the
  cards and packs.

## Cases to handle

- 1, 3, 5 or 12 exercises in a pack; long names; large text size
- Double tap, tap during any step, Back button (puts the cards back), leaving the app halfway through
- A tear let go halfway, a tear from right to left, a very fast flick
- "Remove animations" switched on in Android: the cards appear at once, with no tear needed
- Screen reader: one button opens the pack, and each card is a button
- Phone on silent: no sounds. Sounds, buzz and tilt each have a switch
- The tilt sensor runs only while the pack is on screen, to save battery

## Safety

No internet, no accounts, no permissions beyond vibration, sample data only. It cannot read Gym Log's data.

## Done when

1. All six steps work on Daniel's phone with a finger and with a tap.
2. From tap to dealt cards takes 3 seconds or less, and a tap always skips.
3. It runs smoothly: at 120 frames a second, 95 of 100 frames are on time and nothing visibly stutters.
4. Every case above has been tried.
5. Type check and tests pass.
6. Daniel says what to keep, change or drop.

## Steps

1. Set up the test app and get an empty screen onto the phone (standard)
2. Draw the pack and make the tear follow the finger (complex)
3. Cards rise, deal, turn over; foil and tilt (complex)
4. Sounds and buzzes (standard)
5. Skip, Back, no-animation mode, screen reader, switches (standard)
6. Measure frames on the phone, record the screen, fix what stutters (complex)
7. Ultron review of the code, then a short checklist for Daniel to try

The first Android build takes about 8 minutes, later ones about 1 (from `docs/release-apk.md`).

## Not in this test

Real routines, earning copies, the set cards, rest timer, Food, Stats, own-picture import, and any change to Gym Log.

## If you like it: moving it into Gym Log (a separate plan)

- The opening sits between the green Start button and `useActiveWorkoutStore.start()`. The workout and its clock start
  when a card is chosen, never while the pack is opening.
- `start()` always begins at the first exercise today, so starting with another card needs a small change there.
- All start paths need a decision: next day, another day, a routine's play button (Workout and Routines tabs), the
  routine preview, a workout built on the spot, and "Repeat workout".
- Settings gets Classic / Cards and "Pack opening: full, quick or off", so older phones and hurried days are covered.
- Release the sound players when the screen closes, and react when Android's "Remove animations" is changed while the app
  is open (Pack Test reads it at launch).
- Wait until the other sessions' work is finished and committed.
