import { BlendMode, BlurStyle, ClipOp, FilterMode, MipmapMode, PaintStyle, Skia, StrokeJoin, TileMode, type SkCanvas, type SkFont, type SkImage, type SkTypeface } from '@shopify/react-native-skia';
import type { PackInfo } from './sample';
import { auraFx } from './shaders';
import { PACK } from './theme';

/** The front of a booster pack: picture, burst, title, banner. 232 by 332. */
const W = 232, H = 332;
/** Where the lines burst from and the figure stands. */
const MID = { x: 116, y: 142 };

const col = (c: string, a = 1) => { const f = Skia.Color(c); return Float32Array.of(f[0]!, f[1]!, f[2]!, a); };
const ink = (c: string, a = 1) => { const p = Skia.Paint(); p.setAntiAlias(true); p.setColor(col(c, a)); return p; };
const pen = (c: string, w: number, a = 1) => { const p = ink(c, a); p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(w); p.setStrokeJoin(StrokeJoin.Round); return p; };
const down = (y0: number, y1: number, stops: [string, number][], at: number[] | null = null) => { const p = ink('#000000'); p.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(0, y0), Skia.Point(0, y1), stops.map(([c, a]) => col(c, a)), at, TileMode.Clamp)); return p; };
const rnd = (n: number) => { const v = Math.sin(n * 91.7 + 13.1) * 43758.5; return v - Math.floor(v); };

/** A lifter from behind, until you give the pack your own picture. Drawn as a right half, mirrored. */
const HALF = Skia.Path.MakeFromSVGString('M0 150C22 150 40 170 41 200C42 226 33 246 26 256C30 270 44 280 66 286C98 292 122 300 136 316C158 306 182 300 196 288C202 262 196 226 190 196C178 188 172 168 180 152C190 136 214 136 222 152C230 168 226 184 220 194C232 226 244 268 238 300C230 330 196 350 160 372C158 396 150 430 134 470C122 512 104 560 100 600C102 650 118 720 122 840H0Z')!;
const EDGE = Skia.Path.MakeFromSVGString('M0 150C22 150 40 170 41 200C42 226 33 246 26 256C30 270 44 280 66 286C98 292 122 300 136 316C158 306 182 300 196 288C202 262 196 226 190 196C178 188 172 168 180 152C190 136 214 136 222 152C230 168 226 184 220 194C232 226 244 268 238 300C230 330 196 350 160 372C158 396 150 430 134 470C122 512 104 560 100 600C102 650 118 720 122 840')!;
/** The middle of the back and the edges of the big back muscles; only hinted at. */
const BACK = Skia.Path.MakeFromSVGString('M0 330C5 400 5 500 0 610M112 352C96 392 78 470 66 560M118 306C86 296 52 300 24 322')!;
const SIZE = 0.41;

function twice(c: SkCanvas, draw: () => void) {
  for (const s of [1, -1]) { c.save(); c.translate(MID.x, MID.y - 330 * SIZE); c.scale(s * SIZE, SIZE); draw(); c.restore(); }
}

/** A loaded bar across the raised hands. */
function bar(c: SkCanvas, y: number, dark: string, light: string) {
  c.save();
  c.translate(MID.x, y);
  c.rotate(-7, 0, 0);
  const steel = down(-3, 3, [['#FFFFFF', 1], ['#8F959E', 1], ['#3B3F46', 1]]);
  c.drawRect(Skia.XYWHRect(-150, -2.6, 300, 5.2), steel);
  for (const s of [1, -1]) for (const [x, r, w] of [[84, 39, 10], [96, 34, 8], [106, 26, 7]] as const) {
    const plate = Skia.RRectXY(Skia.XYWHRect(s > 0 ? x : -x - w, -r, w, r * 2), 3, 3);
    c.drawRRect(plate, down(-r, r, [[light, 1], [dark, 1], ['#0B0B0E', 1]], [0, 0.45, 1]));
    c.drawRRect(plate, pen('#FFFFFF', 0.9, 0.55));
  }
  c.restore();
}

function burst(c: SkCanvas, info: PackInfo) {
  const { dark, light, hot } = PACK[info.colour];
  const back = ink('#000000');
  back.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(MID.x, MID.y), 235, [col(hot), col(light), col(dark), col('#0B0709')], [0, 0.26, 0.68, 1], TileMode.Clamp));
  c.drawRect(Skia.XYWHRect(0, 0, W, H), back);
  // Speed lines, thick at the edge and sharp towards the middle.
  for (let i = 0; i < 110; i++) {
    const a = ((i + rnd(i) * 0.8) / 110) * Math.PI * 2, near = 58 + rnd(i + 200) * 78, wide = 0.004 + rnd(i + 400) * 0.017, p = Skia.Path.Make();
    p.moveTo(MID.x + Math.cos(a) * near, MID.y + Math.sin(a) * near);
    p.lineTo(MID.x + Math.cos(a - wide) * 340, MID.y + Math.sin(a - wide) * 340);
    p.lineTo(MID.x + Math.cos(a + wide) * 340, MID.y + Math.sin(a + wide) * 340);
    p.close();
    c.drawPath(p, i % 3 ? ink('#FFFFFF', 0.2 + rnd(i + 600) * 0.32) : ink('#12060A', 0.42));
  }
  // Print dots fading up from the bottom.
  for (let y = 0; y < 17; y++) for (let x = 0; x < 34; x++) {
    const r = 2.9 * (1 - y / 17);
    if (r > 0.35) c.drawCircle(x * 7 + (y % 2) * 3.5, H - 24 - y * 6.2, r, ink('#0B0709', 0.34));
  }
}

function figure(c: SkCanvas, info: PackInfo) {
  const { dark, light, hot } = PACK[info.colour];
  // The glow is the figure blurred, pushed upwards by noise so it burns.
  const rec = Skia.Surface.Make(W, H);
  if (rec) {
    const m = rec.getCanvas(), blur = ink('#FFFFFF');
    blur.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 17, false));
    twice(m, () => m.drawPath(HALF, blur));
    rec.flush();
    const mask = rec.makeImageSnapshot(), fire = ink('#000000');
    fire.setShader(auraFx.makeShaderWithChildren([...col(hot).slice(0, 3), ...col(light).slice(0, 3)], [mask.makeShaderOptions(TileMode.Decal, TileMode.Decal, FilterMode.Linear, MipmapMode.None)]));
    fire.setBlendMode(BlendMode.Screen);
    c.drawRect(Skia.XYWHRect(0, 0, W, H), fire);
  }
  if (info.colour !== 'green') bar(c, 77, dark, light);
  twice(c, () => c.drawPath(HALF, ink('#070508')));
  const soft = (colour: string, width: number, blur: number, a: number) => { const p = pen(colour, width, a); p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true)); return p; };
  twice(c, () => {
    // The fire lights the figure from behind: soft and wide on the skin, sharp on the outline.
    c.save();
    c.clipPath(HALF, ClipOp.Intersect, true);
    c.drawPath(EDGE, soft(light, 64, 15, 0.8));
    c.drawPath(EDGE, soft(hot, 22, 6, 0.85));
    c.drawPath(BACK, soft(light, 13, 7, 0.5));
    c.restore();
    c.drawPath(EDGE, pen('#FFFFFF', 3.4, 0.95));
  });
}

function own(c: SkCanvas, art: SkImage) {
  const k = Math.max(W / art.width(), H / art.height()), w = W / k, h = H / k;
  c.drawImageRectOptions(art, Skia.XYWHRect((art.width() - w) / 2, (art.height() - h) * 0.25, w, h), Skia.XYWHRect(0, 0, W, H), FilterMode.Linear, MipmapMode.Linear, Skia.Paint());
}

export interface Print { heavy: SkTypeface; body: SkTypeface }

/** Text with a printed outline, as on a game box. */
function title(c: SkCanvas, text: string, x: number, y: number, font: SkFont, colours: [string, string, string], size: number) {
  c.drawText(text, x + 2, y + 5, pen('#000000', size * 0.24, 0.5), font);
  c.drawText(text, x, y, pen('#0B0709', size * 0.24), font);
  c.drawText(text, x, y, pen('#FFFFFF', size * 0.11), font);
  c.drawText(text, x, y, down(y - size * 0.78, y, [[colours[0], 1], [colours[1], 1], [colours[2], 1]], [0, 0.5, 1]), font);
}

export function printPack(c: SkCanvas, info: PackInfo, count: number, f: Print, art: SkImage | null) {
  const { dark, light, hot } = PACK[info.colour];
  if (art) own(c, art);
  else { burst(c, info); figure(c, info); }
  c.drawRect(Skia.XYWHRect(0, 0, W, 86), down(26, 86, [['#0B0709', 0.78], ['#0B0709', 0]]));
  c.drawRect(Skia.XYWHRect(0, 178, W, H - 178), down(178, 262, [['#0B0709', 0], ['#0B0709', 0.92]]));

  // Maker's name, just under the tear line.
  const small = Skia.Font(f.heavy, 13), name = 'GYM LOG', nw = small.getTextWidth(name);
  c.drawRRect(Skia.RRectXY(Skia.XYWHRect(12, 51, nw + 16, 20), 4, 4), ink('#F8F1E0'));
  c.drawText(name, 20, 66, ink('#0B0709'), small);

  // The Japanese name down the side.
  const kana = Skia.Font(f.heavy, info.kana.length > 3 ? 27 : 32), step = info.kana.length > 3 ? 27 : 34;
  [...info.kana].forEach((ch, i) => {
    const x = W - 14 - (step + kana.getTextWidth(ch)) / 2, y = 78 + i * step, shift = 'ッュィョ'.includes(ch) ? [3, -3] : [0, 0];
    c.drawText(ch, x + shift[0]!, y + shift[1]!, pen('#0B0709', 6), kana);
    c.drawText(ch, x + shift[0]!, y + shift[1]!, ink('#FFFFFF'), kana);
  });

  // The name, leaning like it is moving.
  const word = info.title.toUpperCase();
  let size = 66;
  while (size > 30 && Skia.Font(f.heavy, size).getTextWidth(word) > 186) size -= 2;
  const big = Skia.Font(f.heavy, size), wide = big.getTextWidth(word);
  c.save();
  c.translate(W / 2 - 4, 252);
  c.rotate(-5, 0, 0);
  c.skew(-0.13, 0);
  title(c, word, -wide / 2 + 4, 0, big, ['#FFFFFF', hot, light], size);
  c.restore();

  let line = Skia.Font(f.body, 13);
  if (line.getTextWidth(info.muscles) > 148) line = Skia.Font(f.body, (13 * 148) / line.getTextWidth(info.muscles));
  c.drawText(info.muscles, 13, 289, ink('#F4F0E8'), line);

  // A star with what is inside.
  c.save();
  c.translate(194, 281);
  c.rotate(10, 0, 0);
  c.scale(0.84, 0.84);
  const star = Skia.Path.Make();
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, r = i % 2 ? 25 : 30.5; if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(r, 0); }
  star.close();
  c.drawPath(star, pen('#0B0709', 4));
  c.drawPath(star, down(-30, 30, [['#FFF3B8', 1], ['#FFC93A', 1], ['#F08A1C', 1]]));
  const num = Skia.Font(f.heavy, 23), cards = Skia.Font(f.heavy, 10), n = `${count}+1`, word2 = 'CARDS';
  c.drawText(n, -num.getTextWidth(n) / 2, 4, ink('#1A0B06'), num);
  c.drawText(word2, -cards.getTextWidth(word2) / 2, 16, ink('#1A0B06'), cards);
  c.restore();

  seal(c, 0, dark);
  seal(c, H - 26, dark);
  // The hole it hangs from in the shop.
  const hole = ink('#000000');
  hole.setBlendMode(BlendMode.Clear);
  c.drawRRect(Skia.RRectXY(Skia.XYWHRect(W / 2 - 15, 9, 30, 9), 4.5, 4.5), hole);
  c.drawRRect(Skia.RRectXY(Skia.XYWHRect(W / 2 - 15.5, 8.5, 31, 10), 5, 5), pen('#FFFFFF', 1, 0.4));
}

/** The pressed ends of the foil. */
function seal(c: SkCanvas, y: number, dark: string) {
  c.save();
  c.clipRect(Skia.XYWHRect(0, y, W, 26), ClipOp.Intersect, true);
  c.drawRect(Skia.XYWHRect(0, y, W, 26), down(y, y + 26, [['#E9EBEF', 1], ['#AEB3BC', 1], ['#DDE0E6', 1]]));
  c.drawRect(Skia.XYWHRect(0, y, W, 26), ink(dark, 0.55));
  for (let k = 0; k < 7; k++) {
    c.drawRect(Skia.XYWHRect(0, y + k * 3.9, W, 1.5), ink('#FFFFFF', 0.26));
    c.drawRect(Skia.XYWHRect(0, y + k * 3.9 + 1.5, W, 1.4), ink('#000000', 0.3));
  }
  c.restore();
  c.drawRect(Skia.XYWHRect(0, y ? y - 1 : 26, W, 1.2), ink('#000000', 0.5));
}
