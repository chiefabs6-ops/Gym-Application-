import { describe, expect, it } from 'vitest';
import { formatClock, localTime, parseClock } from '../clock';

describe('typed times of day', () => {
  it('reads times with a separator and plain digits from the number keyboard', () => {
    expect(['18:30', '7.05', '1830', '705', '9', '00:00', ' 23:59 '].map(parseClock)).toEqual([1110, 425, 1110, 425, 540, 0, 1439]);
  });

  it('refuses times that do not exist', () => {
    expect(['', '24:00', '12:60', '2460', '1:5', 'abc', '12345'].map(parseClock)).toEqual([null, null, null, null, null, null, null]);
  });

  it('turns a local day and time into a moment and back', () => {
    const t = localTime('2026-10-23', 1110);
    expect(new Date(t)).toEqual(new Date(2026, 9, 23, 18, 30));
    expect(formatClock(t)).toBe('18:30');
  });
});
