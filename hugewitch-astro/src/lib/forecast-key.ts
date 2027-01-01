import { shortHash } from './pb-cache';

// Bump when Starluck's aspect set, orbs, or response shape changes. Cached
// forecasts are keyed by this, so a bump invalidates every row.
const CACHE_VERSION = 'v1';

/**
 * Deterministic hash of the chart fields Starluck's forecast depends on.
 *
 * `house` is excluded: it is derived from `lon` and `houses`, and the route
 * fills it in after hashing. Key order is normalized by sorting, so the hash
 * does not depend on object property order.
 */
export function hashChart(chart: Record<string, unknown>): string {
  const canonical: Record<string, unknown> = {};

  const planets = chart?.planets as Record<string, Record<string, unknown>> | undefined;
  if (planets) {
    const sortedPlanets: Record<string, unknown> = {};
    for (const [name, data] of Object.entries(planets).sort(([a], [b]) => a.localeCompare(b))) {
      sortedPlanets[name] = { lon: data.lon, retro: data.retro };
    }
    canonical.planets = sortedPlanets;
  }

  const houses = chart?.houses as number[] | undefined;
  if (houses) canonical.houses = houses;

  const angles = chart?.angles as Record<string, unknown> | undefined;
  if (angles) {
    const sortedAngles: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(angles).sort(([a], [b]) => a.localeCompare(b))) {
      sortedAngles[name] = value;
    }
    canonical.angles = sortedAngles;
  }

  return shortHash(JSON.stringify(canonical));
}

export function buildCacheKey(
  chart: Record<string, unknown>,
  start: string,
  days: number,
  stepHours: number,
  timezone: string
): string {
  return `${CACHE_VERSION}:${hashChart(chart)}:${start}:${days}:${stepHours}:${timezone}`;
}

/**
 * Cache key for a planet-to-planet (mundane) forecast. The data is
 * place-independent and has no natal chart, so the key is the range alone.
 */
export function buildMundaneCacheKey(
  start: string,
  days: number,
  stepHours: number,
  timezone: string
): string {
  return `${CACHE_VERSION}:mundane:${start}:${days}:${stepHours}:${timezone}`;
}
