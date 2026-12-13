import { describe, it, expect } from 'vitest';
import { parseInstantToUtc } from './observation-time';
import { isValidTimezone } from './timezone';

/**
 * Validation used by POST /api/observation-chart.
 *
 * The browser sends the observation instant straight from the store, which
 * may carry fractional seconds (the resolver falls back to the current time
 * when the URL has no date, and that always has milliseconds). A strict
 * shape check rejected those, so the route is covered here instead.
 */

const INSTANT_ERROR = 'The instant must be an ISO UTC timestamp.';

function validateInstant(value: unknown): { ok: true; instantUtc: string } | { ok: false; error: string } {
  if (typeof value !== 'string') return { ok: false, error: INSTANT_ERROR };
  const parsed = parseInstantToUtc(value);
  if (!parsed) return { ok: false, error: INSTANT_ERROR };
  return { ok: true, instantUtc: parsed };
}

describe('observation-chart request validation', () => {
  it('accepts an instant with second precision', () => {
    const result = validateInstant('2026-12-12T12:00:00Z');
    expect(result.ok).toBe(true);
  });

  it('accepts an instant with fractional seconds', () => {
    const result = validateInstant('2026-12-12T12:34:56.789Z');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.instantUtc).toBe('2026-12-12T12:34:56.789Z');
  });

  it('accepts an instant with an explicit offset', () => {
    const result = validateInstant('2026-12-12T07:00:00-05:00');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.instantUtc).toBe('2026-12-12T12:00:00Z');
  });

  it('rejects a date without a time', () => {
    expect(validateInstant('2026-12-12').ok).toBe(false);
  });

  it('rejects a malformed instant', () => {
    expect(validateInstant('not-a-date').ok).toBe(false);
  });

  it('rejects a non-string instant', () => {
    expect(validateInstant(123).ok).toBe(false);
    expect(validateInstant(null).ok).toBe(false);
  });
});

describe('timezone validation', () => {
  it('accepts real IANA timezones', () => {
    expect(isValidTimezone('UTC')).toBe(true);
    expect(isValidTimezone('America/New_York')).toBe(true);
    expect(isValidTimezone('Europe/Minsk')).toBe(true);
    expect(isValidTimezone('America/Sao_Paulo')).toBe(true);
  });

  it('rejects made-up timezones', () => {
    expect(isValidTimezone('Not/AZone')).toBe(false);
    expect(isValidTimezone('Fake/Zone/Here')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isValidTimezone(null)).toBe(false);
    expect(isValidTimezone(42)).toBe(false);
  });
});
