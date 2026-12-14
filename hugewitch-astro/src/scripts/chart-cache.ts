// Lightweight TTL cache for biwheel chart data.
// Keyed by instantUtc + placeId so that repeated queries for the same observation
// return cached data instead of hitting Starluck.
//
// TTL is 5 minutes — astrology positions don't change in seconds, and 5 minutes
// prevents stale data while still caching repeated queries during a session.

const CACHE_TTL_MS = 5 * 60 * 1_000; // 5 minutes

interface CacheEntry {
  data: unknown;
  expires: number;
}

const cache = new Map<string, CacheEntry>;

/** Normalize an instant UTC string to seconds precision (matching parseInstantToUtc). */
export function normalizeInstantUtc(instantUtc: string): string {
  // Reject fractional seconds beyond .SSS (millis) — keep only up to .SS
  const normalized = instantUtc.replace(/\.\d{2,}/, '');
  // Ensure trailing .000 is removed if present
  return normalized.replace(/\.000$/, '').replace(/Z$/, 'Z');
}

/** Cache key for an observation chart request. */
function key(instantUtc: string, placeId: string): string {
  return `${normalizeInstantUtc(instantUtc)}:${placeId}`;
}

/** Return cached data if valid, else null. */
export function getChart(instantUtc: string, placeId: string): unknown | null {
  const entry = cache.get(key(instantUtc, placeId));
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(key(instantUtc, placeId));
    return null;
  }
  return entry.data;
}

/** Store chart data with TTL expiry. */
export function setChart(instantUtc: string, placeId: string, data: unknown): void {
  cache.set(key(instantUtc, placeId), {
    data,
    expires: Date.now() + CACHE_TTL_MS,
  });
}

/** Clear all cached data (e.g., on location change). */
export function clearCache(): void {
  cache.clear();
}

/** Exported for testing/debugging only. */
export function cacheSize(): number {
  return cache.size;
}
