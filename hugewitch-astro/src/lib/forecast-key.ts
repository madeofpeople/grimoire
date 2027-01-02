import { shortHash } from './pb-cache';
import { ANGLE_POINTS } from './astrology';
import type { KerykeionChart } from '../types/chart';

type ChartLike = KerykeionChart | Record<string, unknown>;

// Bump when Kerykeion's aspect set, orbs, or response shape changes. Cached
// forecasts are keyed by this, so a bump invalidates every row.
const CACHE_VERSION = 'v2';

/**
 * Deterministic hash of the chart fields Kerykeion's forecast depends on.
 *
 * `house` is excluded: it is derived from `lon` and `houses`, and the route
 * fills it in after hashing. Key order is normalized by sorting, so the hash
 * does not depend on object property order.
 */
export function hashChart(chart: ChartLike): string {
  const canonical: Record<string, unknown> = {};
  const subject = (chart as Record<string, unknown>)?.subject as Record<string, unknown> | undefined;

  const points = subject?.points as Record<string, Record<string, unknown>> | undefined;
  if (points) {
    const sortedPoints: Record<string, unknown> = {};
    for (const [name, data] of Object.entries(points).sort(([a], [b]) => a.localeCompare(b))) {
      if ((ANGLE_POINTS as readonly string[]).includes(name)) continue;
      sortedPoints[name] = { abs_pos: data.abs_pos, retrograde: data.retrograde };
    }
    canonical.points = sortedPoints;
  }

  const houses = subject?.houses as number[] | undefined;
  if (houses) canonical.houses = houses;

  return shortHash(JSON.stringify(canonical));
}

export function buildCacheKey(
  chart: ChartLike,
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
  timezone: string
): string {
  return `${CACHE_VERSION}:mundane:${start}:${days}:${timezone}`;
}
