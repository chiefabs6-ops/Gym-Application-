import {
  BlurStyle, ClipOp, PaintStyle, Skia, StrokeCap, TileMode,
  type SkCanvas, type SkImage, type SkPaint, type SkPath, type SkTypeface,
} from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';
import type { CardInfo, PackInfo } from './sample';
import { creaseFx } from './shaders';
import { INK, METAL, METAL_AT, PAPER } from './theme';
import { printPack } from './wrapper';

/** Everything is drawn once into pictures; while it moves the phone only shows those pictures. */
export const PACK_W = 232, PACK_H = 332, CUT = 42;
/** The strip that comes off: down to just under the crooked tear line. */
export const STRIP = CUT + 6;
export const CARD_W = 200, CARD_H = 280;
export interface Fonts { semi: SkTypeface; body: SkTypeface; heavy: SkTypeface }

const px = Math.min(3.5, PixelRatio.get());
const col = (c: string, a = 1) => { const f = Skia.Color(c); return a === 1 ? f : Float32Array.of(f[0]!, f[1]!, f[2]!, a); };

function picture(w: number, h: number, scale: number, draw: (c: SkCanvas) => void): SkImage {
  const W = Math.ceil(w * scale), H = Math.ceil(h * scale);
  const surface = Skia.Surface.MakeOffscreen(W, H) ?? Skia.Surface.Make(W, H);
  if (!surface) throw new Error('No room to draw a picture');
  const canvas = surface.getCanvas();
  canvas.scale(scale, scale);
  draw(canvas);
  surface.flush();
  return surface.makeImageSnapshot().makeNonTextureImage();
}

function paint(set: (p: SkPaint) => void): SkPaint {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  set(p);
  return p;
}
const fill = (c: string, a = 1) => paint((p) => p.setColor(col(c, a)));
const line = (c: string, w: number, a = 1) => paint((p) => { p.setColor(col(c, a)); p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(w); p.setStrokeCap(StrokeCap.Round); });
const ramp = (x0: number, y0: number, x1: number, y1: number, stops: [string, number][], at: number[] | null = null) =>
  paint((p) => p.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(x0, y0), Skia.Point(x1, y1), stops.map(([c, a]) => col(c, a)), at, TileMode.Clamp)));
const box = (x: number, y: number, w: number, h: number, r: number) => Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r);

/** Fine engraved lines around a plate, different for every number. */
function engrave(c: SkCanvas, no: number, colour: string, width: number, alpha = 1, hole: string | null = INK) {
  const n = 9 + ((no * 7) % 14), rx = 62 + ((no * 11) % 30), ry = 16 + ((no * 13) % 38), thin = line(colour, width, alpha);
  c.drawCircle(100, 112, 93, thin);
  c.drawCircle(100, 112, 89, line(colour, width * 2.4, alpha));
  for (let i = 0; i < n; i++) {
    c.save();
    c.rotate((i * 180) / n, 100, 112);
    c.drawOval(Skia.XYWHRect(100 - rx, 112 - ry, rx * 2, ry * 2), thin);
    c.restore();
  }
  if (hole) c.drawCircle(100, 112, 15, fill(hole));
  c.drawCircle(100, 112, 15, line(colour, width * 1.8, alpha));
  c.drawCircle(100, 112, 10, thin);
}

function wrap(text: string, width: number, measure: (t: string) => number): string[] {
  const out: string[] = [];
  for (const word of text.split(' ')) {
    const last = out[out.length - 1];
    if (last !== undefined && measure(`${last} ${word}`) <= width) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

export function cardFace(info: CardInfo, fonts: Fonts, art: SkImage | null): SkImage {
  const { stops, line: metal } = METAL[info.tier];
  return picture(CARD_W, CARD_H, 0.82 * px, (c) => {
    c.drawRRect(box(0, 0, 200, 280, 15), ramp(0, 0, 200, 280, stops.map((s) => [s, 1]), METAL_AT));
    const inner = box(5, 5, 190, 270, 11);
    c.drawRRect(inner, fill('#0D0D10'));
    c.save();
    c.clipRRect(inner, ClipOp.Intersect, true);
    if (art) {
      const k = Math.max(190 / art.width(), 270 / art.height()), w = 190 / k, h = 270 / k;
      c.drawImageRect(art, Skia.XYWHRect((art.width() - w) / 2, (art.height() - h) * 0.3, w, h), Skia.XYWHRect(5, 5, 190, 270), Skia.Paint());
    } else engrave(c, info.no, metal, 1.15);
    c.drawRect(Skia.XYWHRect(5, 125, 190, 150), ramp(0, 125, 0, 218, [['#0A0A0C', 0], ['#0A0A0C', 0.93]]));
    const font = Skia.Font(fonts.semi, 28), white = fill(PAPER), rows = wrap(info.name, 172, (t) => font.getTextWidth(t)).slice(0, 3);
    rows.forEach((t, i) => c.drawText(t, 15, 260 - (rows.length - 1 - i) * 31, white, font));
    c.restore();
  });
}

export function cardBack(): SkImage {
  return picture(CARD_W, CARD_H, 1.15 * px, (c) => {
    c.drawRRect(box(0, 0, 200, 280, 15), fill('#D8D2C4'));
    c.drawRRect(box(5, 5, 190, 270, 11), fill('#121215'));
    const ivory = line('#D8D2C4', 1);
    c.drawRRect(box(13, 13, 174, 254, 8), ivory);
    for (let i = 0; i < 12; i++) { c.save(); c.rotate(i * 15, 100, 140); c.drawOval(Skia.XYWHRect(20, 110, 160, 60), ivory); c.restore(); }
    c.drawCircle(100, 140, 84, ivory);
    c.drawRect(Skia.XYWHRect(62, 134, 76, 12), fill('#D8D2C4'));
    c.drawRect(Skia.XYWHRect(70, 116, 12, 48), fill('#D8D2C4'));
    c.drawRect(Skia.XYWHRect(118, 116, 12, 48), fill('#D8D2C4'));
  });
}

/** A soft shadow, once, instead of a blur on every frame. */
export const cardShadow = (): SkImage => picture(CARD_W + 80, CARD_H + 80, 0.5, (c) =>
  c.drawRRect(box(40, 40, 200, 280, 15), paint((p) => { p.setColor(col('#000000', 0.75)); p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 15, true)); })));

/** Three soft dots side by side: white, cream and gold. */
export const sparkDots = (): SkImage => picture(96, 32, 1, (c) => ['#FFFFFF', '#FFE7B0', '#F0B84A'].forEach((dot, i) => {
  const x = 16 + i * 32;
  c.drawCircle(x, 16, 16, paint((p) => p.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(x, 16), 16, [col('#FFFFFF', 1), col(dot, 0.7), col(dot, 0)], [0, 0.26, 1], TileMode.Clamp))));
}));

/** The engraved cloth of the table. */
export const cloth = (): SkImage => picture(900, 900, 1.4, (c) => {
  const thin = line('#FFFFFF', 1.3);
  for (let i = 0; i < 30; i++) { c.save(); c.rotate(i * 6, 450, 450); c.drawOval(Skia.XYWHRect(10, 260, 880, 380), thin); c.restore(); }
});

/** The crooked line the wrapper tears along. */
const jag = Array.from({ length: 59 }, (_, i) => CUT + Math.sin(i * 2.7) * 1.7 + Math.sin(i * 1.13 + 2) * 2.1);
const jagAt = (i: number) => jag[Math.min(jag.length - 1, i)]!;
const ZIG = 26;

function outline(top: 'zig' | 'tear', bottom: 'zig' | 'tear'): SkPath {
  const path = Skia.Path.Make();
  const edge = (kind: 'zig' | 'tear', y: number, tooth: number, back: boolean) => {
    const n = kind === 'zig' ? ZIG : 58;
    for (let k = 0; k <= n; k++) {
      const i = back ? n - k : k, x = (i / n) * PACK_W, at = kind === 'tear' ? jagAt(i) : y + (i % 2 ? tooth : 0);
      if (!back && k === 0) path.moveTo(x, at); else path.lineTo(x, at);
    }
  };
  edge(top, 0, 5, false);
  edge(bottom, PACK_H, -5, true);
  path.close();
  return path;
}

export interface PackArt { full: SkImage; body: SkImage; strip: SkImage; inside: SkPath }

/** The creases of the foil, shared by every pack. */
export const creases = (): SkImage => picture(PACK_W, PACK_H, 1.5, (c) => c.drawRect(Skia.XYWHRect(0, 0, PACK_W, PACK_H), paint((p) => p.setShader(creaseFx.makeShader([])))));

export function packArt(info: PackInfo, count: number, fonts: Fonts, art: SkImage | null): PackArt {
  const scale = 1.2 * px, front = picture(PACK_W, PACK_H, scale, (c) => printPack(c, info, count, fonts, art));
  const cut = (shape: SkPath, torn: boolean, height = PACK_H) => picture(PACK_W, height, scale, (c) => {
    c.save();
    c.clipPath(shape, ClipOp.Intersect, true);
    c.drawImageRect(front, Skia.XYWHRect(0, 0, front.width(), front.height()), Skia.XYWHRect(0, 0, front.width() / scale, front.height() / scale), Skia.Paint());
    c.restore();
    if (!torn) return;
    // The torn edge shows the white inside of the foil.
    const edge = Skia.Path.Make();
    jag.forEach((y, i) => (i ? edge.lineTo((i / 58) * PACK_W, y) : edge.moveTo(0, y)));
    c.save();
    c.clipPath(shape, ClipOp.Intersect, true);
    c.drawPath(edge, line('#FFFFFF', 4.4, 0.9));
    c.restore();
  });
  const inside = Skia.Path.Make();
  inside.addRect(Skia.XYWHRect(2, CUT - 5, PACK_W - 4, 70));
  return { full: cut(outline('zig', 'zig'), false), body: cut(outline('tear', 'zig'), true), strip: cut(outline('zig', 'tear'), true, STRIP), inside };
}
