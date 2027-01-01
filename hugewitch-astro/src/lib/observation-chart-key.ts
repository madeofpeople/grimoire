import { createHash } from 'node:crypto';

// Bump when Starluck's aspect set, orbs, or response shape changes.
// Cached observation charts are keyed by this, so a bump invalidates every row.
const CACHE_VERSION = 'v1';
const HASH_LENGTH = 16;

/**
 * Deterministic hash of the inputs that determine an observation chart.
 * 
 * The inputs are the wall date/time, timezone, and location (lat/lon).
 * We use a pipe-separated string of these values to ensure a stable hash.
 */
export function hashObservationInputs(
  wallDate: string,
  wallTime: string,
  timezone: string,
  lat: number,
  lon: number
): string {
  const keyInput = `${wallDate}|${wallTime}|${timezone}|${lat}|${lon}`;
  return createHash('sha256').update(keyInput).digest('hex').slice(0, HASH_LENGTH);
}

export function buildObservationCacheKey(
  wallDate: string,
  wallTime: string,
  timezone: string,
  lat: number,
  lon: number
): string {
  return `${CACHE_VERSION}:${hashObservationInputs(wallDate, wallTime, timezone, lat, lon)}`;
}
