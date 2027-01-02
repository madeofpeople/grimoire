// Padded UTC range for a local calendar range.
//
// The forecast API takes UTC dates while the UI shows wall time. A local day
// range is widened by the zone offsets at both boundaries and rounded out to
// whole UTC days, so no hit inside the visible range is missed.

import { Temporal } from 'temporal-polyfill';
import { formatInstantUtc } from './observation-time';

export function buildPaddedUtcRange(
  localStart: string,
  localDays: number,
  timeZone: string,
): { utcStart: string; utcDays: number } {
  // Local range start at 00:00:00 in the observation timezone
  const localStartZoned = Temporal.ZonedDateTime.from({
    timeZone,
    year: parseInt(localStart.slice(0, 4), 10),
    month: parseInt(localStart.slice(5, 7), 10),
    day: parseInt(localStart.slice(8, 10), 10),
    hour: 0, minute: 0, second: 0,
  });

  // Local range end (exclusive) at 00:00:00 of the day after the last visible day
  const localEndZoned = localStartZoned.add({ days: localDays });

  // Get offsets at boundaries
  const startOffset = localStartZoned.offsetNanoseconds / 1_000_000_000; // seconds
  const endOffset = localEndZoned.offsetNanoseconds / 1_000_000_000; // seconds

  // UTC instants of the local boundaries
  const utcStartInstant = localStartZoned.toInstant();
  const utcEndInstant = localEndZoned.toInstant();

  // Pad by the zone offsets
  const paddedStartInstant = utcStartInstant.subtract({ seconds: startOffset });
  const paddedEndInstant = utcEndInstant.add({ seconds: endOffset });

  // Round padded start down to UTC day boundary
  const paddedStartZoned = paddedStartInstant.toZonedDateTimeISO('UTC');
  const roundedStartZoned = Temporal.ZonedDateTime.from({
    timeZone: 'UTC',
    year: paddedStartZoned.year,
    month: paddedStartZoned.month,
    day: paddedStartZoned.day,
    hour: 0, minute: 0, second: 0,
  });

  // Calculate padded days - convert paddedEndInstant to UTC ZonedDateTime
  const paddedEndZoned = paddedEndInstant.toZonedDateTimeISO('UTC');
  const utcDays = Math.ceil(roundedStartZoned.until(paddedEndZoned).total('days'));

  return {
    utcStart: formatInstantUtc(roundedStartZoned.toInstant().toString()).slice(0, 10), // UTC date only
    utcDays: Math.max(1, Math.min(365, utcDays)), // clamp to 1-365
  };
}
