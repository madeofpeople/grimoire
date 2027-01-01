import { Temporal } from 'temporal-polyfill';

/** Days in a month for the given year (1-indexed month). */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * Format a Date as YYYY-MM-DD in the system local timezone.
 */
export function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Parse an RFC 3339 instant into a UTC ISO string at seconds precision.
 * Accepts 'Z' or an explicit offset. Rejects date-only values, values without
 * a time, malformed offsets, invalid dates, and unsupported fractional precision.
 */
export function parseInstantToUtc(value: string): string | null {
  if (!value || typeof value !== 'string') return null;

  // Check for unsupported fractional precision (more than seconds)
  if (/\.\d{4,}/.test(value)) return null;

  // Check for date-only values (no time component)
  if (!/T\d{2}:\d{2}:\d{2}/.test(value)) return null;

  try {
    const instant = Temporal.Instant.from(value);
    // Return at seconds precision (YYYY-MM-DDTHH:mm:ssZ)
    return instant.toString({ fractionalSecondDigits: 'auto' });
  } catch {
    return null;
  }
}

/**
 * Wall clock fields in a specific IANA timezone.
 */
export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * Render an instant as wall-clock fields in a specific IANA timezone.
 */
export function instantToWall(instantUtc: string, timeZone: string): WallTime {
  const instant = Temporal.Instant.from(instantUtc);
  const zoned = instant.toZonedDateTimeISO(timeZone);
  return {
    year: zoned.year,
    month: zoned.month,
    day: zoned.day,
    hour: zoned.hour,
    minute: zoned.minute,
    second: zoned.second,
  };
}

/**
 * Result of interpreting wall-clock fields in an IANA timezone.
 */
export type WallResolution =
  | { ok: true; instantUtc: string; ambiguous: boolean }
  | { ok: false; reason: 'nonexistent' };

/**
 * Interpret wall-clock fields in an IANA timezone and return the UTC instant.
 * Returns ok=false with reason='nonexistent' for a spring-forward gap.
 * For ambiguous autumn times, returns the later UTC occurrence with ambiguous=true.
 */
export function wallToInstant(wall: WallTime, timeZone: string): WallResolution {
  try {
    // Try with 'reject' disambiguation - throws on gap or ambiguity
    const zoned = Temporal.ZonedDateTime.from({
      timeZone,
      year: wall.year,
      month: wall.month,
      day: wall.day,
      hour: wall.hour,
      minute: wall.minute,
      second: wall.second,
    }, { disambiguation: 'reject' });

    return { ok: true, instantUtc: zoned.toInstant().toString({ fractionalSecondDigits: 'auto' }), ambiguous: false };
  } catch (error) {
    if (error instanceof RangeError) {
      // Check if it's a gap (nonexistent) or ambiguity
      const earlier = Temporal.ZonedDateTime.from({
        timeZone,
        year: wall.year,
        month: wall.month,
        day: wall.day,
        hour: wall.hour,
        minute: wall.minute,
        second: wall.second,
      }, { disambiguation: 'earlier' });

      const later = Temporal.ZonedDateTime.from({
        timeZone,
        year: wall.year,
        month: wall.month,
        day: wall.day,
        hour: wall.hour,
        minute: wall.minute,
        second: wall.second,
      }, { disambiguation: 'later' });

      // A gap (spring-forward nonexistent time) maps to a shifted wall
      // time; verify the wall fields round-trip before treating the
      // earlier/later instants as an ambiguity.
      const probe = earlier.toInstant().toZonedDateTimeISO(timeZone);
      const wallMatches =
        probe.year === wall.year &&
        probe.month === wall.month &&
        probe.day === wall.day &&
        probe.hour === wall.hour &&
        probe.minute === wall.minute &&
        probe.second === wall.second;
      if (!wallMatches) {
        // Nonexistent time (spring-forward gap)
        return { ok: false, reason: 'nonexistent' };
      }

      const ambiguous = earlier.epochMilliseconds !== later.epochMilliseconds
        && earlier.offset !== later.offset;

      if (ambiguous) {
        // Return the later UTC occurrence for ambiguous times
        return {
          ok: true,
          instantUtc: later.toInstant().toString({ fractionalSecondDigits: 'auto' }),
          ambiguous: true,
        };
      }

      // Nonexistent time (spring-forward gap)
      return { ok: false, reason: 'nonexistent' };
    }
    // Other errors (invalid date, etc.)
    return { ok: false, reason: 'nonexistent' };
  }
}

/**
 * Interpret wall-clock fields in an IANA timezone, shifting forward when the
 * wall time does not exist (a spring-forward gap).
 *
 * Date-only controls use this: the calendar date the user picked always wins,
 * even when the preserved wall time falls inside a daylight saving gap. The
 * time is moved to the first instant that exists on that date.
 */
export function wallToInstantCompatible(
  wall: WallTime,
  timeZone: string,
): { ok: true; instantUtc: string } | { ok: false; reason: 'nonexistent' } {
  try {
    const zoned = Temporal.ZonedDateTime.from({
      timeZone,
      year: wall.year,
      month: wall.month,
      day: wall.day,
      hour: wall.hour,
      minute: wall.minute,
      second: wall.second,
    }, { disambiguation: 'compatible' });

    return {
      ok: true,
      instantUtc: zoned.toInstant().toString({ fractionalSecondDigits: 'auto' }),
    };
  } catch {
    return { ok: false, reason: 'nonexistent' };
  }
}

/**
 * Change the observation place while preserving the wall date/time.
 * Returns the new UTC instant, or { ok: false, reason: 'nonexistent' } for a spring-forward gap.
 * Returns ambiguous: true if the wall time was ambiguous in the new timezone.
 */
export function changePlaceKeepingWallTime(
  instantUtc: string,
  oldTimeZone: string,
  newTimeZone: string,
): { ok: true; instantUtc: string; ambiguous: boolean } | { ok: false; reason: 'nonexistent' } {
  const wall = instantToWall(instantUtc, oldTimeZone);
  const result = wallToInstant(wall, newTimeZone);
  return result;
}

/**
 * Format an instant as 'YYYY-MM-DD' in the given timezone.
 */
export function formatLocalDate(instantUtc: string, timeZone: string): string {
  const instant = Temporal.Instant.from(instantUtc);
  const zoned = instant.toZonedDateTimeISO(timeZone);
  const year = zoned.year.toString().padStart(4, '0');
  const month = zoned.month.toString().padStart(2, '0');
  const day = zoned.day.toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format an instant as 'YYYY-MM-DD HH:mm' in the given timezone.
 * This is the format Starluck's `datetime_local` expects.
 */
export function formatLocalDateTime(instantUtc: string, timeZone: string): string {
  const instant = Temporal.Instant.from(instantUtc);
  const zoned = instant.toZonedDateTimeISO(timeZone);
  const year = zoned.year.toString().padStart(4, '0');
  const month = zoned.month.toString().padStart(2, '0');
  const day = zoned.day.toString().padStart(2, '0');
  const hour = zoned.hour.toString().padStart(2, '0');
  const minute = zoned.minute.toString().padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

/**
 * Canonical URL form: 'YYYY-MM-DDTHH:mm:ssZ'.
 */
export function formatInstantUtc(instantUtc: string): string {
  const instant = Temporal.Instant.from(instantUtc);
  return instant.toString({ fractionalSecondDigits: 'auto' });
}
