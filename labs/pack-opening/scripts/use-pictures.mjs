/**
 * Takes the pictures the card script made (card-studio/out/pictures) into this test app.
 * Only names that belong to a card or a pack are used. The pictures stay out of git.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), studio = join(root, '..', '..', 'card-studio');
const from = join(studio, 'out', 'pictures'), to = join(root, 'assets', 'pictures');
const names = new Set(existsSync(join(studio, 'cards.json')) ? JSON.parse(readFileSync(join(studio, 'cards.json'), 'utf8')).cards.map((c) => c.file) : []);
for (const p of ['push', 'pull', 'legs', 'cardio']) names.add(`pack-${p}`);
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
const files = existsSync(from) ? readdirSync(from).filter((f) => /\.jpg$/.test(f) && names.has(f.replace(/\.jpg$/, ''))) : [];
for (const f of files) cpSync(join(from, f), join(to, f));
writeFileSync(join(root, 'src', 'pictures.generated.ts'), `// Made by scripts/use-pictures.mjs\nexport const FILES: Record<string, number> = {\n${files.map((f) => `  '${f.replace(/\.jpg$/, '')}': require('../assets/pictures/${f}'),\n`).join('')}};\n`);
console.log(`${files.length} of your own pictures`);
