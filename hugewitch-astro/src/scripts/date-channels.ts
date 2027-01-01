// Thin adapter over the shared observation store.
//
// The observation store owns the single UTC instant; this module reads and
// writes that instant as local wall-clock fields in the observation place
// timezone.

import { observationStore } from './observation-state';
import { instantToWall, wallToInstant, wallToInstantCompatible, type WallTime } from '../lib/observation-time';

function getPlaceTimezone(): string {
  const place = observationStore().place;
  return place?.timezone ?? 'America/New_York';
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
  const tz = getPlaceTimezone();
  const currentInstant = observationStore().instantUtc;
  const current = instantToWall(currentInstant, tz);

  const wall: WallTime = {
    year,
    month,
    day,
    hour: current.hour,
    minute: current.minute,
    second: current.second,
  };

  const result = wallToInstant(wall, tz);
  if (result.ok) {
    observationStore().setInstant(result.instantUtc);
    return true;
  }

  const shifted = wallToInstantCompatible(wall, tz);
  if (!shifted.ok) {
    console.warn('[date-channels] Invalid date:', { year, month, day });
    return false;
  }
  observationStore().setInstant(shifted.instantUtc);
  return true;
}

/**
 * Days in a month for the given year (1-indexed month).
 */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * Set the local calendar year of the shared observation, keeping the current
 * month, day, and wall-clock time.
 *
 * The day is clamped to the length of the target month, so 29 February in a
 * leap year becomes 28 February in a common year instead of failing.
 */
export function setYear(year: number): boolean {
  const tz = getPlaceTimezone();
  const currentInstant = observationStore().instantUtc;
  const current = instantToWall(currentInstant, tz);
  const day = Math.min(current.day, daysInMonth(year, current.month));

  const wall: WallTime = {
    year,
    month: current.month,
    day,
    hour: current.hour,
    minute: current.minute,
    second: current.second,
  };

  const result = wallToInstant(wall, tz);
  if (result.ok) {
    observationStore().setInstant(result.instantUtc);
    return true;
  }

  const shifted = wallToInstantCompatible(wall, tz);
  if (!shifted.ok) {
    console.warn('[date-channels] Invalid year:', { year });
    return false;
  }
  observationStore().setInstant(shifted.instantUtc);
  return true;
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
 * Set the local wall-clock date and time of the shared observation.
 * The value is interpreted in the observation place timezone and keeps the
 * current second, matching the date-only setter.
 * Returns false when the wall time does not exist (spring-forward gap).
 */
export function setDateTime(value: LocalDateTime): boolean {
  const tz = getPlaceTimezone();
  const currentInstant = observationStore().instantUtc;
  const current = instantToWall(currentInstant, tz);

  const wall: WallTime = {
    year: value.year,
    month: value.month,
    day: value.day,
    hour: value.hour,
    minute: value.minute,
    second: current.second,
  };

  const result = wallToInstant(wall, tz);
  if (!result.ok) {
    console.warn('[date-channels] Invalid wall time (spring-forward gap):', value);
    return false;
  }

  observationStore().setInstant(result.instantUtc);
  return true;
}

// Stored date values (local ISO date strings).
const dateStore: Record<string, string> = {};

/**
 * Get the local calendar date from the store.
 */
export function getDate(key: string): string | undefined {
  return dateStore[key];
}

/**
 * Set the local calendar date in the store.
 */
export function setDate(key: string, value: string): void {
  dateStore[key] = value;
}

/**
 * Subscribe to date changes for a given key.
 * Returns the current stored date.
 */
export function subscribeToDate(key: string, callback: (date: string | undefined) => void): void {
  const current = getDate(key);
  callback(current);
  // Since we don't have a real event system, we just call once.
  // In a real app, this would set up a proper subscription.
}
