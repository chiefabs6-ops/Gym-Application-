"""Turns your own pictures into card art for Gym Log.

Easiest way: put pictures in the `art` folder and double-click "Make my cards.bat"
(or drop pictures straight onto that file).

It writes three things to `out`, and never changes or deletes your pictures:
  my-cards.zip   every card in one file, for the app (it can import this once the card look is built)
  my-cards.html  every card, to check how they look
  pictures/      the resized pictures

How a picture finds its card:
  by name    bench-press-barbell.png, "Leg Press.png", squat_00012_.png
  by number  5.png is card 5 (see --names)
  for a pack pack-push.png, pack-pull.png, pack-legs.png, pack-cardio.png
  by asking  anything else: you type a few letters and pick. The answer is remembered.
"""
import argparse
import hashlib
import html
import json
import re
import shutil
import sys
import webbrowser
import zipfile
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("This needs Pillow. Run this once, then try again:\n  py -m pip install pillow")

HERE = Path(__file__).resolve().parent
KINDS = {".png", ".jpg", ".jpeg", ".jfif", ".webp", ".bmp"}
SHORT_SIDE, LONG_SIDE = 900, 1800  # sharp on a phone at full card size, with room to zoom
BACKDROP = (13, 13, 16)  # behind see-through pictures
# The front of a pack takes a picture too. These are not cards, so they are counted apart.
PACKS = [{"id": f"pack-{n}", "no": 0, "file": f"pack-{n}", "name": f"Pack: {n}", "set": "Pack"} for n in ("push", "pull", "legs", "cardio")]


def words(text: str) -> list[str]:
    """'ComfyUI_Bench Press_00012_' -> ['bench', 'press']. Counters and tool names aren't part of a name."""
    parts = re.split(r"[^a-z0-9]+", text.lower())
    return [p for p in parts if p and not p.isdigit() and p not in {"comfyui", "img", "image", "card", "copy", "final"}]


def match(stem: str, cards: list[dict]) -> dict | None:
    """The one card this file name can only mean, or None when it's unclear."""
    if re.fullmatch(r"\s*[0-9]+\s*", stem):
        return next((c for c in cards if c["no"] and c["no"] == int(stem)), None)
    have = set(words(stem))
    if not have:
        return None
    # Every word in the file name has to be in the card's name. A single word only counts when it is the whole name of
    # an exercise ("squat", not "back"), and "row" could be any of five.
    fits = [c for c in cards if have <= set(c["file"].split("-"))]
    named = [c for c in fits if have == set(words(c["name"].split("(")[0]))]
    if len(have) == 1:
        return named[0] if len(named) == 1 and have != {"row"} else None
    if len(fits) > 1:
        fits = [c for c in fits if have == set(c["file"].split("-"))] or named
    return fits[0] if len(fits) == 1 else None


def fingerprint(f: Path) -> str:
    """The picture itself, not its name: ComfyUI starts again at 00001, so names come back with other pictures."""
    return hashlib.sha256(f.read_bytes()).hexdigest()[:24]


def ask(name: str, cards: list[dict]) -> dict | None | bool:
    """Asks which card a picture is for. None: skip this one. False: stop asking."""
    print(f"\nWhich card is {name}?")
    while True:
        try:
            typed = input("  Type part of the exercise, Enter to skip, q to skip all: ").strip().lower()
        except EOFError:  # nobody is there to answer
            return False
        if not typed:
            return None
        if typed == "q":
            return False
        found = [c for c in cards if all(t in c["name"].lower() for t in typed.split())]
        if len(found) == 1:
            print(f"  -> {found[0]['name']}")
            return found[0]
        if not found:
            print("  No exercise like that.")
            continue
        for i, c in enumerate(found, 1):
            print(f"   {i}. {c['name']}")
        try:
            pick = input("  Number: ").strip()
        except EOFError:
            return False
        if re.fullmatch("[0-9]+", pick) and 1 <= int(pick) <= len(found):
            return found[int(pick) - 1]


def take_in(files: list[Path], art: Path) -> None:
    """Copies pictures dropped onto the .bat into the art folder, without replacing a different one."""
    for f in files:
        if f.suffix.lower() not in KINDS or not f.is_file():
            print(f"  skipped {f.name}: not a picture")
            continue
        if f.resolve().parent == art.resolve():
            continue
        to, n = art / f.name, 2
        while to.exists() and to.read_bytes() != f.read_bytes():
            to, n = art / f"{f.stem}_{n}{f.suffix}", n + 1
        shutil.copyfile(f, to)  # gets today's date, so what you just dropped is the newest


def shrink(path: Path) -> Image.Image:
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)  # phone photos are often stored sideways
        if im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info:
            im = im.convert("RGBA")
            flat = Image.new("RGB", im.size, BACKDROP)
            flat.paste(im, mask=im.getchannel("A"))
            im = flat
        im = im.convert("RGB")
        k = min(1, SHORT_SIDE / min(im.size), LONG_SIDE / max(im.size))
        return im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS) if k < 1 else im


def wall(cards: list[dict], done: dict[str, dict]) -> str:
    """The check page: every card, with its picture or the file name it is waiting for."""
    tiles = []
    for c in cards + PACKS:
        name = html.escape(re.sub(r" \(.*\)$", "", c["name"]))
        d = done.get(c["id"])
        if d:
            tiles.append(f'<figure class="card"><div class="art" style="background-image:url(\'{d["picture"]}\')"></div><figcaption><b>{name}</b>{c["set"]}</figcaption></figure>')
        else:
            tiles.append(f'<figure class="card none"><figcaption><b>{name}</b>needs {c["file"]}.png</figcaption></figure>')
    return f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>My cards</title><style>
body{{margin:0;padding:32px;background:#0a0a0c;color:#f4f0e8;font:16px/1.35 system-ui,sans-serif}}h1{{margin:0 0 4px}}p{{margin:0 0 24px;color:#c9c6bf}}
main{{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:20px}}
.card{{position:relative;aspect-ratio:5/7;margin:0;border-radius:15px;padding:5px;background:linear-gradient(135deg,#7a5717,#f0cb6b 22%,#a87a22 46%,#ffedb5 60%,#8a6119 82%,#e7bc55)}}
.art{{position:absolute;inset:5px;border-radius:11px;background:#0d0d10 50% 30%/cover}}.art:after{{content:"";position:absolute;inset:44% 0 0;border-radius:0 0 11px 11px;background:linear-gradient(transparent,rgba(10,10,12,.92) 62%)}}
figcaption{{position:absolute;left:17px;right:12px;bottom:15px;font-size:14px}}b{{display:block;font-size:20px;line-height:1.15}}
.none{{background:#111114;outline:1px dashed #55555f;outline-offset:-1px;color:#a9a8a6;overflow-wrap:anywhere}}</style>
<h1>My cards</h1><p>{sum(c['id'] in done for c in cards)} of {len(cards)} have a picture. In the app you can still move and zoom each one.</p><main>{''.join(tiles)}</main></html>"""


def main() -> None:
    sys.stdout.reconfigure(errors="replace")  # a Japanese file name must not stop the script
    ap = argparse.ArgumentParser(description="Turns your pictures into card art for Gym Log.")
    ap.add_argument("pictures", nargs="*", type=Path, help="pictures to add to the art folder first")
    ap.add_argument("--art", type=Path, default=HERE / "art", help="folder with your pictures")
    ap.add_argument("--out", type=Path, default=HERE / "out", help="where the results go")
    ap.add_argument("--names", action="store_true", help="list every card's number and file name, then stop")
    ap.add_argument("--no-ask", action="store_true", help="skip pictures with an unclear name")
    ap.add_argument("--no-open", action="store_true", help="don't open the check page")
    a = ap.parse_args()

    cards = json.loads((HERE / "cards.json").read_text("utf-8"))["cards"]
    if a.names:
        for c in cards + PACKS:
            print(f"{c['no'] or '':>2}  {c['file']:<36}{c['name']}")
        return
    if a.pictures:
        a.art.mkdir(parents=True, exist_ok=True)
        take_in(a.pictures, a.art)
    if not a.art.is_dir():
        sys.exit(f"There is no folder {a.art}")

    pics = a.out / "pictures"
    if a.art.resolve() in (a.out.resolve(), pics.resolve()):
        sys.exit("The pictures and the results can't share a folder: your pictures would be replaced by smaller ones.\nPick another --out.")

    # Remembered next to the results, so your own folder (it may be on another PC) stays untouched.
    a.out.mkdir(parents=True, exist_ok=True)
    memory = a.out / "names.json"
    try:
        known = json.loads(memory.read_text("utf-8"))
    except (OSError, ValueError):
        known = {}

    asking = not a.no_ask and sys.stdin.isatty()
    chosen: dict[str, list[Path]] = {}
    everything = cards + PACKS
    by_id = {c["id"]: c for c in everything}
    unclear, replaced, broken = [], [], []
    for f in sorted((p for p in a.art.iterdir() if p.is_file() and p.suffix.lower() in KINDS), key=lambda p: (-p.stat().st_mtime, p.name)):
        card = match(f.stem, everything)
        if card is None:
            try:
                key = fingerprint(f)
            except OSError:
                broken.append(f.name)
                continue
            card = by_id.get(known.get(key))
            if card is None and asking:
                card = ask(f.name, everything)
                if card is False:
                    asking, card = False, None
                elif card:
                    known[key] = card["id"]
                    memory.write_text(json.dumps(known, indent=2), "utf-8")  # at once, so closing the window loses nothing
        if card is None:
            unclear.append(f.name)
            continue
        chosen.setdefault(card["id"], []).append(f)  # newest first

    pics.mkdir(exist_ok=True)
    done = {}
    for card in (c for c in everything if c["id"] in chosen):
        for f in chosen[card["id"]]:
            if card["id"] in done:
                replaced.append(f.name)
                continue
            try:
                im = shrink(f)
            except Exception:  # Pillow has many ways to say "damaged"; one bad file must not stop the rest
                broken.append(f.name)  # the next older picture for this card gets its turn
                continue
            im.save(pics / f"{card['file']}.jpg", quality=88, optimize=True)
            done[card["id"]] = {"id": card["id"], "name": card["name"], "picture": f"pictures/{card['file']}.jpg", "x": 50, "y": 30, "zoom": 1}

    on_packs = [d for i, d in done.items() if i.startswith("pack-")]
    on_cards = [d for i, d in done.items() if not i.startswith("pack-")]
    if done:
        # Written beside the old file and swapped in at the end, so a failure never leaves half a zip.
        part = a.out / "my-cards.zip.part"
        with zipfile.ZipFile(part, "w", zipfile.ZIP_STORED) as z:
            z.writestr("cards.json", json.dumps({"version": 1, "cards": on_cards, "packs": on_packs}, indent=2))
            for d in done.values():
                z.write(a.out / d["picture"], d["picture"])
        part.replace(a.out / "my-cards.zip")
    (a.out / "my-cards.html").write_text(wall(cards, done), "utf-8")

    print(f"\n{len(on_cards)} of {len(cards)} cards and {len(on_packs)} of {len(PACKS)} packs have a picture.")
    ignored = sorted(p.name for p in a.art.iterdir() if p.is_file() and p.suffix.lower() not in KINDS and not p.name.startswith("."))
    ignored += sorted(f"{p.name} (a folder)" for p in a.art.iterdir() if p.is_dir())
    for title, names in (("Not sure which card", unclear), ("Older picture for the same card, not used", replaced), ("Could not be read", broken), ("Skipped, only pictures directly in the folder are used", ignored)):
        if names:
            print(f"{title}:")
            for n in names:
                print(f"  {n}")
    if done:
        print(f"\nYour cards are in {a.out / 'my-cards.zip'}")
    else:
        print(f"\nPut pictures in {a.art} and run this again. Run with --names to see the file names.")
    if not a.no_open:
        webbrowser.open((a.out / "my-cards.html").resolve().as_uri())


if __name__ == "__main__":
    main()
