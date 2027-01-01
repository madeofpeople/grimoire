import { describe, it, expect } from 'vitest';
import { daysInMonth, monthChunks } from './month-chunks';

describe('monthChunks', () => {
  it('splits a window into calendar months from the start day', () => {
    expect(monthChunks({ year: 2026, month: 12, day: 31 }, 3)).toEqual([
      { localStart: '2026-12-31', localDays: 1 },
      { localStart: '2027-01-01', localDays: 31 },
      { localStart: '2027-02-01', localDays: 28 },
    ]);
  });

  it('starts mid-month when the observation is mid-month', () => {
    expect(monthChunks({ year: 2026, month: 6, day: 15 }, 2)).toEqual([
      { localStart: '2026-06-15', localDays: 16 },
      { localStart: '2026-07-01', localDays: 31 },
    ]);
  });

  it('handles a leap February', () => {
    expect(monthChunks({ year: 2028, month: 2, day: 1 }, 1)).toEqual([
      { localStart: '2028-02-01', localDays: 29 },
    ]);
  });

  it('rolls over the year boundary', () => {
    expect(monthChunks({ year: 2026, month: 11, day: 1 }, 3).map((chunk) => chunk.localStart)).toEqual([
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
    ]);
  });

  it('returns nothing for a zero-month window', () => {
    expect(monthChunks({ year: 2026, month: 1, day: 1 }, 0)).toEqual([]);
  });
});

describe('daysInMonth', () => {
  it('returns the month length', () => {
    expect(daysInMonth(2026, 1)).toBe(31);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
  });
});
