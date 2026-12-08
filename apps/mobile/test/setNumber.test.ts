import { describe, expect, it } from 'vitest';
import { parseSetNumber } from '../src/components/setNumber';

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
