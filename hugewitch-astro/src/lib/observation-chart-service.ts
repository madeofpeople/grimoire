// Observation chart computation with the PocketBase cache.
//
// An observation chart is fully determined by its wall-clock time and location.
// The key is a hash of those inputs and the payload is the natal chart, stored verbatim.
// Both /api/observation-chart and /api/transits read forecasts through here.

import type PocketBase from 'pocketbase';
import { computeNatalChart } from './natal-chart-service';
import { buildObservationCacheKey } from './observation-chart-key';

const CACHE_COLLECTION = 'natal_cache';

export interface ObservationChartResult {
  chart: Record<string, unknown>;
  cache: 'HIT' | 'MISS';
  key: string;
}

/**
 * Read from the natal_cache collection.
 * A cache read must never fail the request: no row and an unavailable
 * PocketBase both mean "compute it".
 */
async function readCache(pb: PocketBase, key: string): Promise<Record<string, unknown> | null> {
  try {
    const row = await pb
      .collection(CACHE_COLLECTION)
      .getFirstListItem(pb.filter('user = {:user} && key = {:key}', { user: pb.authStore.record?.id, key }));
    return row.chart ? (row.chart as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Best-effort write. A unique-index violation on a concurrent miss is
 * expected, and the response has already been computed.
 */
async function writeCache(
  pb: PocketBase,
  key: string,
  wallDate: string,
  wallTime: string,
  timezone: string,
  lat: number,
  lon: number,
  chart: Record<string, unknown>,
): Promise<void> {
  try {
    await pb.collection(CACHE_COLLECTION).create({
      user: pb.authStore.record?.id,
      key,
      chart,
      birth_hash: `${wallDate}|${wallTime}|${timezone}|${lat}|${lon}`,
    });
  } catch {
    // Ignored: the caller already has the chart.
  }
}

/**
 * Resolve an observation chart, checking the natal_cache first.
 */
export async function getObservationChart(
  pb: PocketBase,
  wallDate: string,
  wallTime: string,
  timezone: string,
  lat: number,
  lon: number,
): Promise<ObservationChartResult> {
  const key = buildObservationCacheKey(wallDate, wallTime, timezone, lat, lon);

  const cachedChart = await readCache(pb, key);
  if (cachedChart) {
    return { chart: cachedChart, cache: 'HIT', key };
  }

  const chart = await computeNatalChart(wallDate, wallTime, timezone, lat, lon);

  await writeCache(pb, key, wallDate, wallTime, timezone, lat, lon, chart);

  return { chart, cache: 'MISS', key };
}
