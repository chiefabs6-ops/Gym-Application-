# Card art for Gym Log

This folder turns pictures into card art. You need **71 card pictures** (one per exercise) and **4 pack pictures**.
Any number is fine to start with: a card without a picture keeps its engraved face.

What the cards and packs look like: [`docs/design/card-collector`](../docs/design/card-collector)

- `packs.jpg`: the four packs. The glowing figure is only a stand-in for your picture.
- `cards.jpg`: the cards without a picture
- `guide-card.jpg` and `guide-pack.jpg`: which parts of a picture get covered
- `screens/`: every screen of the mockup

## The pictures

| | Card | Pack |
|---|---|---|
| Size | 832 x 1216, upright | 832 x 1216, upright |
| Face and action | top 60%, in the middle | between 25% and 60% from the top, a little left |
| Gets covered | bottom 25% (exercise name) | top 13% (torn off), bottom 40% (title), right edge (Japanese name) |
| Name the file | like the exercise: `bench-press-barbell.png` | `pack-push.png`, `pack-pull.png`, `pack-legs.png`, `pack-cardio.png` |

Every name is in `cards.json` (`file`), or run `py make_cards.py --names`. A file that is only a number is
that card's number: `5.png` is card 5. ComfyUI's own counters (`plank_00003_.png`) are ignored.

## The look

- Anime for adults: serious, muscular, dramatic. No chibi, no cartoon mascots, nothing childish.
- One adult person per picture, doing the exercise with the right equipment
- Dark gym or plain dark background, strong light from behind, so the outline glows
- The same art style on all of them, so they look like one set
- No text, logos or watermarks in the picture. The app adds the names.
- Light colour per pack: Push red and orange, Pull blue, Legs amber, Cardio green

A prompt to start from (change the exercise and the colour):

> anime illustration, one muscular adult athlete doing a barbell bench press, side view, correct form, dark gym,
> strong orange rim light, dramatic shadows, detailed ink lines, cel shading, face and barbell in the upper half,
> dark empty floor at the bottom

> Avoid: chibi, child, cute, text, watermark, logo, extra arms, extra fingers, bent bar

## Making the cards

1. Install Python, then run `py -m pip install pillow` once.
2. Put the pictures in `card-studio/art`, or drop them onto `Make my cards.bat`. To read another folder, such as the
   one ComfyUI saves to: `py make_cards.py --art "D:\ComfyUI\output"`
3. Double-click `Make my cards.bat`. If a name isn't clear it asks which card it is, and remembers
   that picture.
4. `out/my-cards.html` opens and shows which cards are done.

The result is `out/my-cards.zip`. Your own pictures are never changed.

## Good to know

- Your pictures are **not** uploaded to GitHub: `art/` and `out/` are ignored, because this repo is public. To move them
  to another PC, copy the `art` folder yourself.
- Characters from real anime belong to their makers. Fine for your own phone, but not for a version you publish in a
  store. Use characters of your own for that.
- Don't use the app's exercise pictures (RepDB) as input for AI. Their licence doesn't allow it.
- The app can't import the zip yet. That comes when the card look is built.
