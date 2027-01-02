// Forecast computation with the PocketBase cache.
//
// A forecast is fully determined by its inputs, so the key is a hash of those
// inputs and the payload is the transit event list, stored verbatim. Both
// /api/forecast and /api/transits read forecasts through here.

import type PocketBase from 'pocketbase';
import { postKerykeion } from './kerykeion';
import { buildCacheKey, buildMundaneCacheKey, hashChart } from './forecast-key';
import { cacheGet, cachePut } from './pb-cache';
import type { KerykeionChart } from '../types/chart';

const CACHE_COLLECTION = 'transit_cache';

/** Kerykeion responded with a non-2xx status: a 502-worthy upstream failure. */
export class KerykeionHttpError extends Error {
  constructor(public status: number) {
    super(`Kerykeion forecast request failed: HTTP ${status}`);
  }
}

export interface ForecastResult {
  transits: unknown[];
  cache: 'HIT' | 'MISS';
  key: string;
}

export async function getForecast(
  pb: PocketBase,
  userId: string,
  chart: KerykeionChart,
  start: string,
  days: number,
  stepHours: number,
  timezone: string,
): Promise<ForecastResult> {
  const key = buildCacheKey(chart, start, days, stepHours, timezone);

  const cached = await cacheGet<unknown[]>(pb, CACHE_COLLECTION, userId, key, 'hits');
  if (cached) {
    return { transits: cached, cache: 'HIT', key };
  }

  const response = await postKerykeion('forecast', {
    natal: {
      name: chart.subject.name,
      iso_utc_time: chart.subject.iso_formatted_utc_datetime,
      lat: chart.subject.lat,
      lng: chart.subject.lng,
      tz_str: chart.subject.tz_str,
      houses_system_identifier: chart.subject.houses_system_identifier,
    },
    start,
    days,
    step_hours: stepHours,
    timezone,
  });
  if (!response.ok) {
    throw new KerykeionHttpError(response.status);
  }

  const data = await response.json();
  const transits = Array.isArray(data?.events) ? data.events : [];

  await cachePut(pb, CACHE_COLLECTION, {
    user: userId,
    key,
    natal_hash: hashChart(chart),
    window_start: start,
    timezone,
    days,
    step_hours: stepHours,
    hits: transits,
  });

  return { transits, cache: 'MISS', key };
}

/**
 * Planet-to-planet (mundane) forecast. No natal chart: Kerykeion returns exact
 * aspect perfections between the transiting bodies.
 */
export async function getMundaneForecast(
  pb: PocketBase,
  userId: string,
  start: string,
  days: number,
  stepHours: number,
  timezone: string,
): Promise<ForecastResult> {
  const key = buildMundaneCacheKey(start, days, stepHours, timezone);

  const cached = await cacheGet<unknown[]>(pb, CACHE_COLLECTION, userId, key, 'hits');
  if (cached) {
    return { transits: cached, cache: 'HIT', key };
  }

  const response = await postKerykeion('mundane', { start, days, timezone });
  if (!response.ok) {
    throw new KerykeionHttpError(response.status);
  }

  const data = await response.json();
  const transits = Array.isArray(data?.events) ? data.events : [];

  await cachePut(pb, CACHE_COLLECTION, {
    user: userId,
    key,
    natal_hash: 'mundane',
    window_start: start,
    timezone,
    days,
    step_hours: stepHours,
    hits: transits,
  });

  return { transits, cache: 'MISS', key };
}
