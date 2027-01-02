import { describe, it, expect, beforeEach } from 'vitest';
import { observationStore } from './observation-state';
import { getDateTime, setDateParts, setDateTime, setYear } from './date-channels';

/**
 * The date-channel setters rewrite the shared observation's wall clock in the
 * observation place's timezone. The two daylight-saving cases are the whole
 * point of them: a date-only control must win over a gap in the preserved
 * time, while the full date-and-time control must reject a gap.
 */

const NEW_YORK = {
  id: '5128581',
  label: 'New York City',
  latitude: 40.7128,
  longitude: -74.006,
  timezone: 'America/New_York',
};

function setObservation(instantUtc: string): void {
  observationStore().setPlace(NEW_YORK);
  observationStore().setInstant(instantUtc);
}

describe('date-channels', () => {
  // 17:30 UTC is 12:30 in New York (EST).
  beforeEach(() => setObservation('2026-01-15T17:30:00Z'));

  it('reads the wall clock in the observation place timezone', () => {
    expect(getDateTime()).toEqual({ year: 2026, month: 1, day: 15, hour: 12, minute: 30 });
  });

  it('keeps the wall time when the date changes', () => {
    expect(setDateParts(2026, 2, 10)).toBe(true);
    expect(getDateTime()).toEqual({ year: 2026, month: 2, day: 10, hour: 12, minute: 30 });
    // February is still standard time in New York: the UTC offset is unchanged.
    expect(observationStore().instantUtc).toBe('2026-02-10T17:30:00Z');
  });

  it('follows the offset across daylight saving', () => {
    expect(setDateParts(2026, 7, 10)).toBe(true);
    // July is daylight time (UTC-4): 12:30 local is 16:30 UTC.
    expect(observationStore().instantUtc).toBe('2026-07-10T16:30:00Z');
  });

  it('keeps the current second', () => {
    setObservation('2026-01-15T17:30:45Z');
    expect(setDateTime({ year: 2026, month: 1, day: 15, hour: 12, minute: 45 })).toBe(true);
    expect(observationStore().instantUtc).toBe('2026-01-15T17:45:45Z');
  });

  it('shifts a date-only change forward out of a spring-forward gap', () => {
    // 02:30 local on 15 January is a normal night.
    expect(setDateTime({ year: 2026, month: 1, day: 15, hour: 2, minute: 30 })).toBe(true);
    // 8 March 2026: 02:00-03:00 does not exist in New York. The date wins and
    // the time moves to the first instant that exists on that date.
    expect(setDateParts(2026, 3, 8)).toBe(true);
    expect(getDateTime()).toMatchObject({ year: 2026, month: 3, day: 8, hour: 3, minute: 30 });
  });

  it('rejects a spring-forward gap from the date-and-time setter', () => {
    setObservation('2026-03-08T06:30:00Z'); // 01:30 local (EST)
    const before = observationStore().instantUtc;
    expect(setDateTime({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 })).toBe(false);
    expect(observationStore().instantUtc).toBe(before);
  });

  it('clamps the day when the year changes to a shorter month', () => {
    setObservation('2028-02-29T17:00:00Z'); // 12:00 local, leap day
    expect(setYear(2026)).toBe(true);
    expect(getDateTime()).toMatchObject({ year: 2026, month: 2, day: 28, hour: 12, minute: 0 });
  });

  it('keeps month, day and time when only the year changes', () => {
    expect(setYear(2030)).toBe(true);
    expect(getDateTime()).toEqual({ year: 2030, month: 1, day: 15, hour: 12, minute: 30 });
  });
});
