import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** WCAG contrast of the small grey text tokens on the backgrounds they really sit on. */

const root = (file: string) => fileURLToPath(new URL(`../${file}`, import.meta.url).href);
const tailwind = readFileSync(root('tailwind.config.js'), 'utf8');
const theme = readFileSync(root('src/theme.ts'), 'utf8');

type Rgb = [number, number, number];

const pick = (source: string, pattern: RegExp, what: string): string => {
  const m = pattern.exec(source);
  if (!m) throw new Error(`Token not found: ${what}`);
  return m[1]!;
};

const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const rgba = (s: string): { rgb: Rgb; a: number } => {
  const m = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(s);
  if (!m) throw new Error(`Not an rgba colour: ${s}`);
  return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: Number(m[4]) };
};
const over = (top: { rgb: Rgb; a: number }, under: Rgb): Rgb =>
  top.rgb.map((v, i) => v * top.a + under[i]! * (1 - top.a)) as Rgb;

const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const inkBlock = pick(tailwind, /ink:\s*\{([^}]*)\}/, 'ink');
const ink = {
  muted: pick(inkBlock, /muted:\s*'(#[0-9A-Fa-f]{6})'/, 'ink.muted'),
  subtle: pick(inkBlock, /subtle:\s*'(#[0-9A-Fa-f]{6})'/, 'ink.subtle'),
  faint: pick(inkBlock, /faint:\s*'(#[0-9A-Fa-f]{6})'/, 'ink.faint'),
};
const ground = hex(pick(tailwind, /surface:\s*\{\s*DEFAULT:\s*'(#[0-9A-Fa-f]{6})'/, 'surface.DEFAULT'));
const sheet = hex(pick(tailwind, /sheet:\s*'(#[0-9A-Fa-f]{6})'/, 'surface.sheet'));
const raised = rgba(pick(tailwind, /raised:\s*'(rgba\([^)]*\))'/, 'surface.raised'));
const elevated = rgba(pick(tailwind, /elevated:\s*'(rgba\([^)]*\))'/, 'surface.elevated'));

const backgrounds: Record<string, Rgb> = {
  ground,
  sheet,
  'raised on ground': over(raised, ground),
  'raised on sheet': over(raised, sheet),
  'elevated on ground': over(elevated, ground),
  'elevated on sheet': over(elevated, sheet),
  'elevated on raised on ground': over(elevated, over(raised, ground)),
};

describe('contrast of small grey text', () => {
  for (const [name, bg] of Object.entries(backgrounds)) {
    for (const token of ['faint', 'subtle', 'muted'] as const) {
      it(`ink.${token} on ${name} is at least 4.5:1`, () => {
        expect(contrast(hex(ink[token]), bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('keeps the order faint < subtle < muted', () => {
    const l = (t: keyof typeof ink) => luminance(hex(ink[t]));
    expect(l('faint')).toBeLessThan(l('subtle'));
    expect(l('subtle')).toBeLessThan(l('muted'));
  });

  it('theme.ts has the same values as tailwind.config.js', () => {
    const t = (key: string) => pick(theme, new RegExp(`\\b${key}:\\s*'(#[0-9A-Fa-f]{6})'`), `theme ${key}`);
    expect(t('muted').toUpperCase()).toBe(ink.muted.toUpperCase());
    expect(t('subtle').toUpperCase()).toBe(ink.subtle.toUpperCase());
    expect(t('faint').toUpperCase()).toBe(ink.faint.toUpperCase());
    expect(t('bg').toUpperCase()).toBe('#' + ground.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase());
    expect(t('sheet').toUpperCase()).toBe('#' + sheet.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase());
  });
});
