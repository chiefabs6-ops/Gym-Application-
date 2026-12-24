import { describe, expect, it } from 'vitest';
import { fitsSet, parseSetNumber } from '../src/components/setNumber';

describe('fitsSet', () => {
  it('refuses numbers the database would not take', () => {
    expect(fitsSet('weight_kg', 102.5)).toBe(true);
    expect(fitsSet('weight_kg', 10_250)).toBe(false);
    expect(fitsSet('reps', 8.5)).toBe(false);
    expect(fitsSet('reps', null)).toBe(true);
  });
});

describe('parseSetNumber', () => {
  it('parses dot and comma decimals', () => {
    expect(parseSetNumber('62.5')).toBe(62.5);
    expect(parseSetNumber('62,5')).toBe(62.5);
  });
  it('rejects negatives, blanks and junk by default', () => {
    expect(parseSetNumber('-20')).toBeNull();
    expect(parseSetNumber('')).toBeNull();
    expect(parseSetNumber('abc')).toBeNull();
  });
  it('with allowMinus stores the absolute value (ASCII or Unicode minus)', () => {
    expect(parseSetNumber('-20', true)).toBe(20);
    expect(parseSetNumber('\u221220', true)).toBe(20);
    expect(parseSetNumber('-12,5', true)).toBe(12.5);
    expect(parseSetNumber('20', true)).toBe(20);
    expect(parseSetNumber('-', true)).toBeNull();
    expect(parseSetNumber('--5', true)).toBeNull();
  });
});
