/**
 * Draws the packs and cards on this PC, to look at a design without the phone.
 *   node scripts/preview.mjs [folder]     writes packs.png and cards.png
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = process.argv[2] ?? join(root, '.expo', 'preview'), require = createRequire(import.meta.url);
mkdirSync(out, { recursive: true });
const CanvasKit = await require('canvaskit-wasm/bin/full/canvaskit.js')({ locateFile: (f) => join(root, 'node_modules/canvaskit-wasm/bin/full', f) });
global.CanvasKit = CanvasKit;
const { JsiSkApi } = require('@shopify/react-native-skia/lib/commonjs/skia/web');
global.SkiaApi = JsiSkApi(CanvasKit);

const file = join(out, 'bundle.mjs');
await build({
  stdin: { contents: "export * from './src/art'; export { PACKS } from './src/sample'; export { wrapperFx, cardFx } from './src/shaders';", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', outfile: file, logLevel: 'error',
  plugins: [{ name: 'phone', setup(b) {
    b.onResolve({ filter: /^react-native$/ }, () => ({ path: 'rn', namespace: 'stub' }));
    b.onResolve({ filter: /^@shopify\/react-native-skia$/ }, () => ({ path: 'skia', namespace: 'stub' }));
    b.onLoad({ filter: /^rn$/, namespace: 'stub' }, () => ({ contents: 'export const PixelRatio = { get: () => 2.5 };' }));
    b.onLoad({ filter: /^skia$/, namespace: 'stub' }, () => ({ contents: "export const Skia = global.SkiaApi; export * from '@shopify/react-native-skia/lib/module/skia/types';", resolveDir: root }));
  } }],
});
const { PACKS, packArt, creases, cardFace, cardBack, wrapperFx } = await import(pathToFileURL(file).href);
const Skia = global.SkiaApi;
const face = (p) => Skia.Typeface.MakeFreeTypeFaceFromData(Skia.Data.fromBytes(new Uint8Array(readFileSync(join(root, 'node_modules/@expo-google-fonts', p)))));
const fonts = { semi: face('antonio/600SemiBold/Antonio_600SemiBold.ttf'), body: face('instrument-sans/600SemiBold/InstrumentSans_600SemiBold.ttf'), heavy: face('dela-gothic-one/400Regular/DelaGothicOne_400Regular.ttf') };
const save = (name, w, h, draw) => { const s = Skia.Surface.Make(w, h), c = s.getCanvas(); c.clear(Skia.Color('#17131a')); draw(c); s.flush(); writeFileSync(join(out, name), Buffer.from(s.makeImageSnapshot().encodeToBytes())); };
const child = (im, w, h) => im.makeShaderOptions(3, 3, 1, 0, Skia.Matrix().scale(w / im.width(), h / im.height()));

const crease = creases(), S = 1.9;
save('packs.png', Math.round(4 * 252 * S), Math.round(352 * S), (c) => {
  c.scale(S, S);
  PACKS.forEach((p, i) => {
    const art = packArt(p, p.cards.length, fonts, null), paint = Skia.Paint();
    paint.setShader(wrapperFx.makeShaderWithChildren([(i - 1.5) * 0.35, 0.1, 1, 0], [child(art.full, 232, 332), child(crease, 232, 332)]));
    c.save(); c.translate(10 + i * 252, 10); c.drawRect(Skia.XYWHRect(0, 0, 232, 332), paint); c.restore();
  });
});
save('cards.png', 6 * 220, 300, (c) => {
  [...PACKS[0].cards.map((k) => cardFace(k, fonts, null)), cardBack()].forEach((im, i) => c.drawImageRect(im, Skia.XYWHRect(0, 0, im.width(), im.height()), Skia.XYWHRect(10 + i * 220, 10, 200, 280), Skia.Paint()));
});
console.log('drawn');
