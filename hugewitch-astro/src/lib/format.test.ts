import { describe, it, expect } from 'vitest';
import { aspectName, aspectPhrase, formatDateRange, formatDegree, formatDisplayDate, formatDuration, formatPeak, formatTime12Hour, houseLabel, transitLabel } from './format';

describe('formatDegree', () => {
  it('renders degrees and arcminutes', () => {
    expect(formatDegree(0)).toBe('0°00′');
    expect(formatDegree(0.5)).toBe('0°30′');
    expect(formatDegree(1.25)).toBe('1°15′');
  });

  it('carries the sign for negative orbs', () => {
    expect(formatDegree(-0.5)).toBe('-0°30′');
    expect(formatDegree(-1.0166)).toBe('-1°01′');
    expect(formatDegree(-1.25)).toBe('-1°15′');
  });
});

describe('formatDisplayDate', () => {
  it('renders a YYYY-MM-DD date in UTC', () => {
    expect(formatDisplayDate('2026-03-04')).toBe('Mar 4, 2026');
  });

  it('returns an unparsable value unchanged', () => {
    expect(formatDisplayDate('')).toBe('');
    expect(formatDisplayDate('not-a-date')).toBe('not-a-date');
  });

  it('returns an empty string for a missing value', () => {
    // The chart header template formats birth_date before the person loads.
    expect(formatDisplayDate(undefined)).toBe('');
    expect(formatDisplayDate(null)).toBe('');
  });
});

describe('formatTime12Hour', () => {
  it('renders a 12-hour clock with AM/PM', () => {
    expect(formatTime12Hour(14, 5)).toBe('02:05 PM');
    expect(formatTime12Hour(0, 0)).toBe('12:00 AM');
  });
});

describe('formatDuration', () => {
  it('counts both ends of the range', () => {
    expect(formatDuration('2026-03-03', '2026-03-03')).toBe('1d');
    expect(formatDuration('2026-03-03', '2026-03-05')).toBe('3d');
  });
});

describe('formatDateRange', () => {
  it('collapses a single day to one date', () => {
    expect(formatDateRange('2026-03-03', '2026-03-03')).toBe('March 3, 2026');
  });

  it('collapses a same-month range', () => {
    expect(formatDateRange('2026-03-03', '2026-03-05')).toBe('March 3-5, 2026');
  });

  it('keeps both months for a same-year range', () => {
    expect(formatDateRange('2026-03-30', '2026-04-02')).toBe('March 30 – April 2, 2026');
  });

  it('keeps both years for a cross-year range', () => {
    expect(formatDateRange('2026-12-30', '2027-01-02')).toBe('December 30, 2026 – January 2, 2027');
  });
});

describe('aspectName', () => {
  it('keeps the canonical noun', () => {
    expect(aspectName('conjunction')).toBe('conjunction');
    expect(aspectName('opposition')).toBe('opposition');
  });
});

describe('aspectPhrase', () => {
  it('renders sentence forms', () => {
    expect(aspectPhrase('conjunction')).toBe('conjunct');
    expect(aspectPhrase('Conjunction')).toBe('conjunct');
    expect(aspectPhrase('opposition')).toBe('opposite');
    expect(aspectPhrase('quincunx')).toBe('inconjunct');
    expect(aspectPhrase('semi-square')).toBe('semi-square');
    expect(aspectPhrase('sesquiquadrate')).toBe('sesquisquare');
  });

  it('leaves other aspects unchanged', () => {
    expect(aspectPhrase('trine')).toBe('trine');
    expect(aspectPhrase('sextile')).toBe('sextile');
  });
});

describe('houseLabel', () => {
  it('renders Kerykeion house names as ordinals', () => {
    expect(houseLabel('First_House')).toBe('1st');
    expect(houseLabel('Ninth_House')).toBe('9th');
    expect(houseLabel('Twelfth_House')).toBe('12th');
  });

  it('returns an empty string for a missing house', () => {
    expect(houseLabel(null)).toBe('');
    expect(houseLabel(undefined)).toBe('');
  });
});

describe('transitLabel', () => {
  it('uses the display aspect phrase and point labels', () => {
    expect(transitLabel('Mars', 'conjunction', 'Sun', false)).toBe('Mars conjunct Sun');
    expect(transitLabel('Mars', 'opposition', 'Sun', false)).toBe('Mars opposite Sun');
    expect(transitLabel('True_North_Lunar_Node', 'conjunction', 'Pars_Fortunae', false)).toBe('North Node conjunct Part of Fortune');
  });
});

describe('formatPeak', () => {
  it('renders the peak in the observation timezone', () => {
    expect(formatPeak('2026-03-04T12:00:00Z', 'UTC')).toBe('Mar 4, 12:00 PM');
    expect(formatPeak('2026-03-04T12:00:00Z', 'America/New_York')).toBe('Mar 4, 07:00 AM');
  });
});
