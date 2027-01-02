// Observation chart computation with the PocketBase cache.
//
// An observation chart is fully determined by its wall-clock time and location.
// The key is a hash of those inputs and the payload is the natal chart, stored
// verbatim. Both /api/observation-chart and /api/transits read charts through
// here.

import type PocketBase from 'pocketbase';
import { computeNatalChart } from './natal-chart-service';
import { cacheGet, cacheKey, cachePut } from './pb-cache';
import { DEFAULT_HOUSE_SYSTEM, type HouseSystem } from './house-system';
import type { KerykeionChart } from '../types/chart';

const CACHE_COLLECTION = 'natal_cache';

// Bump when Kerykeion's aspect set, orbs, or response shape changes. Cached
// charts are keyed by this, so a bump invalidates every row.
const CACHE_VERSION = 'v3';

export interface ObservationChartResult {
  chart: KerykeionChart;
  cache: 'HIT' | 'MISS';
  key: string;
}

/**
 * Resolve an observation chart, checking the natal_cache first.
 */
export async function getObservationChart(
  pb: PocketBase,
  userId: string,
  wallDate: string,
  wallTime: string,
  timezone: string,
  lat: number,
  lon: number,
  houseSystem: HouseSystem = DEFAULT_HOUSE_SYSTEM,
): Promise<ObservationChartResult> {
  // The wall time and place are the whole input; the same string is stored as
  // birth_hash so a cached row can be traced back to the inputs it answered.
  const inputs = `${wallDate}|${wallTime}|${timezone}|${lat}|${lon}|${houseSystem}`;
  const key = cacheKey(CACHE_VERSION, inputs);

  const cachedChart = await cacheGet<KerykeionChart>(pb, CACHE_COLLECTION, userId, key, 'chart');
  if (cachedChart) {
    return { chart: cachedChart, cache: 'HIT', key };
  }

  const chart = await computeNatalChart(wallDate, wallTime, timezone, lat, lon, houseSystem);

  await cachePut(pb, CACHE_COLLECTION, { user: userId, key, chart, birth_hash: inputs });

  return { chart, cache: 'MISS', key };
}
