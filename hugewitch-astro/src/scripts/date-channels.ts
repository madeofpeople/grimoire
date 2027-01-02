// Thin adapter over the shared observation store.
//
// The observation store owns the single UTC instant; this module reads and
// writes that instant as local wall-clock fields in the observation place
// timezone.

import { observationStore } from './observation-state';
import { daysInMonth, instantToWall, wallToInstant, wallToInstantCompatible, type WallTime } from '../lib/observation-time';

function getPlaceTimezone(): string {
  const place = observationStore().place;
  return place?.timezone ?? 'America/New_York';
}

/**
 * The local wall-clock fields of the shared observation, in the observation
 * place timezone.
 */
export interface LocalDateTime {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
  hour: number;  // 0-23
  minute: number; // 0-59
}

/**
 * Get the current local date and time of the shared observation.
 */
export function getDateTime(): LocalDateTime {
  const tz = getPlaceTimezone();
  const wall = instantToWall(observationStore().instantUtc, tz);
  return { year: wall.year, month: wall.month, day: wall.day, hour: wall.hour, minute: wall.minute };
}

/**
 * Rewrite the shared observation's wall-clock fields.
 *
 * `change` receives the current wall fields in the observation place's
 * timezone and returns the new ones. A wall time that does not exist on the
 * chosen date (a spring-forward gap) fails unless `shiftForward` is set, in
 * which case the time moves to the first instant that exists on that date.
 * Date-only controls set it, so the date the user picked always wins.
 */
function rewriteWall(change: (current: WallTime) => WallTime, shiftForward: boolean): boolean {
  const tz = getPlaceTimezone();
  const current = instantToWall(observationStore().instantUtc, tz);
  const wall = change(current);

  const result = wallToInstant(wall, tz);
  if (result.ok) {
    observationStore().setInstant(result.instantUtc);
    return true;
  }

  if (!shiftForward) return false;

  const shifted = wallToInstantCompatible(wall, tz);
  if (!shifted.ok) return false;
  observationStore().setInstant(shifted.instantUtc);
  return true;
}

/**
 * Set the local calendar date of the shared observation, keeping the current
 * wall-clock time.
 *
 * When the preserved wall time does not exist on the new date (a daylight
 * saving gap), the time is shifted forward to the first instant that exists
 * on that date instead of dropping the change.
 */
export function setDateParts(year: number, month: number, day: number): boolean {
  const ok = rewriteWall((current) => ({ ...current, year, month, day }), true);
  if (!ok) console.warn('[date-channels] Invalid date:', { year, month, day });
  return ok;
}

/**
 * Set the local calendar year of the shared observation, keeping the current
 * month, day, and wall-clock time.
 *
 * The day is clamped to the length of the target month, so 29 February in a
 * leap year becomes 28 February in a common year instead of failing.
 */
export function setYear(year: number): boolean {
  const ok = rewriteWall(
    (current) => ({ ...current, year, day: Math.min(current.day, daysInMonth(year, current.month)) }),
    true,
  );
  if (!ok) console.warn('[date-channels] Invalid year:', { year });
  return ok;
}

/**
 * Set the local wall-clock date and time of the shared observation.
 * The value is interpreted in the observation place timezone and keeps the
 * current second, matching the date-only setter.
 * Returns false when the wall time does not exist (spring-forward gap).
 */
export function setDateTime(value: LocalDateTime): boolean {
  const ok = rewriteWall(
    (current) => ({
      year: value.year,
      month: value.month,
      day: value.day,
      hour: value.hour,
      minute: value.minute,
      second: current.second,
    }),
    false,
  );
  if (!ok) console.warn('[date-channels] Invalid wall time (spring-forward gap):', value);
  return ok;
}
