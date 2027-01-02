// Forecast computation with the PocketBase cache.
//
// A forecast is fully determined by its inputs, so the key is a hash of those
// inputs and the payload is the transit list, stored verbatim. Both
// /api/forecast and /api/transits read forecasts through here.

import type PocketBase from 'pocketbase';
import { postStarluck } from './starluck';
import { buildCacheKey, buildMundaneCacheKey, hashChart } from './forecast-key';
import { cacheGet, cachePut } from './pb-cache';

const CACHE_COLLECTION = 'transit_cache';

/** Starluck responded with a non-2xx status: a 502-worthy upstream failure. */
export class StarluckHttpError extends Error {
  constructor(public status: number) {
    super(`Starluck forecast request failed: HTTP ${status}`);
  }
}

export interface ForecastResult {
  transits: unknown[];
  cache: 'HIT' | 'MISS';
  key: string;
}

// Starluck's forecast endpoint returns 500 when two calls overlap, so calls
// are serialized here. This is a single-process queue: it protects one app
// instance, which is the deployment shape.
let forecastQueue: Promise<unknown> = Promise.resolve();

function serializeForecast<T>(task: () => Promise<T>): Promise<T> {
  const run = forecastQueue.then(task, task);
  forecastQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

// Ensure all planets in the natal chart have a house field.
// Starluck's forecast service requires natal_house for each transit hit.
function ensurePlanetHouses(chart: Record<string, unknown>): void {
  const planets = chart?.planets as Record<string, Record<string, unknown>> | undefined;
  const houses = chart?.houses as number[] | undefined;
  if (!planets) return;
  for (const planet of Object.values(planets)) {
    if (planet.house === undefined || planet.house === null) {
      const lon = planet.lon as number | undefined;
      if (lon !== undefined && houses && houses.length === 12) {
        planet.house = calculateHouseFromCusps(lon, houses);
      } else {
        planet.house = 1; // fallback
      }
    }
  }
}

function calculateHouseFromCusps(lon: number, cusps: number[]): number {
  const normalizedLon = ((lon % 360) + 360) % 360;
  for (let i = 0; i < 12; i++) {
    const cuspStart = ((cusps[i] % 360) + 360) % 360;
    const cuspEnd = ((cusps[(i + 1) % 12] % 360) + 360) % 360;
    if (cuspStart <= cuspEnd) {
      if (normalizedLon >= cuspStart && normalizedLon < cuspEnd) return i + 1;
    } else {
      if (normalizedLon >= cuspStart || normalizedLon < cuspEnd) return i + 1;
    }
  }
  return 1;
}

export async function getForecast(
  pb: PocketBase,
  userId: string,
  chart: Record<string, unknown>,
  start: string,
  days: number,
  stepHours: number,
  timezone: string,
): Promise<ForecastResult> {
  // Hash before ensurePlanetHouses mutates the chart, so the key depends on
  // the inputs Starluck is given rather than on derived house numbers.
  const key = buildCacheKey(chart, start, days, stepHours, timezone);

  const cached = await cacheGet<unknown[]>(pb, CACHE_COLLECTION, userId, key, 'hits');
  if (cached) {
    return { transits: cached, cache: 'HIT', key };
  }

  ensurePlanetHouses(chart);

  const response = await serializeForecast(() =>
    postStarluck('forecast', {
      natal_chart: chart,
      timezone,
      start_date: start,
      days,
      step_hours: stepHours,
    }),
  );
  if (!response.ok) {
    throw new StarluckHttpError(response.status);
  }

  const data = await response.json();
  const transits = Array.isArray(data?.transits) ? data.transits : [];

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
 * Planet-to-planet (mundane) forecast. No natal chart: Starluck compares the
 * transiting bodies to each other with `targets: "transiting"`.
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

  const response = await serializeForecast(() =>
    postStarluck('forecast', {
      targets: 'transiting',
      timezone,
      start_date: start,
      days,
      step_hours: stepHours,
    }),
  );
  if (!response.ok) {
    throw new StarluckHttpError(response.status);
  }

  const data = await response.json();
  const transits = Array.isArray(data?.transits) ? data.transits : [];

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
