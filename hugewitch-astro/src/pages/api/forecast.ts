import type { APIRoute } from 'astro';
import { postStarluck } from '../../lib/starluck';
import { requireUser } from '../../lib/pb-server';
import { isValidTimezone } from '../../lib/timezone';
import {
  buildCacheKey,
  clearInflight,
  getInflight,
  lookupCache,
  setCacheEntry,
  setInflight,
} from '../../lib/forecast-cache';

// Starluck responded with a non-2xx status: a 502-worthy upstream failure,
// distinct from network/other errors which map to 500.
class StarluckHttpError extends Error {
  constructor(public status: number) {
    super(`Starluck forecast request failed: HTTP ${status}`);
  }
}

function withCacheHeaders(res: Response, status: 'HIT' | 'MISS' | 'STALE', key: string): Response {
  res.headers.set('X-Cache', status);
  res.headers.set('X-Cache-Key', key);
  return res;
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

export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (
    typeof input !== 'object' || input === null ||
    !('chart' in input) || typeof input.chart !== 'object' || input.chart === null ||
    !('location' in input.chart) || typeof input.chart.location !== 'object' || input.chart.location === null ||
    !('start' in input) || typeof input.start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.start) ||
    !('days' in input) || typeof input.days !== 'number' || !Number.isInteger(input.days) ||
    input.days < 1 || input.days > 365
  ) {
    return Response.json({ error: 'A natal chart and valid calendar range are required.' }, { status: 400 });
  }

  // R1: Parse and validate step_hours (default 1)
  let stepHours = 1;
  if ('step_hours' in input && typeof input.step_hours === 'number' && Number.isInteger(input.step_hours) && input.step_hours > 0) {
    stepHours = input.step_hours;
  } else if ('step_hours' in input) {
    return Response.json({ error: 'step_hours must be a positive integer.' }, { status: 400 });
  }

  // R1: Parse and validate the timezone (default 'UTC').
  // The natal chart's own timezone must never be used: the start date is a
  // wall-clock date in the requested timezone.
  let timezone = 'UTC';
  if ('timezone' in input) {
    if (!isValidTimezone(input.timezone)) {
      return Response.json({ error: 'timezone must be a valid IANA timezone name.' }, { status: 400 });
    }
    timezone = input.timezone;
  }

  try {
    // Ensure all planets have house field before sending to Starluck
    // Starluck's forecast service requires natal_house for each transit hit
    ensurePlanetHouses(input.chart as Record<string, unknown>);

    const cacheKey = buildCacheKey(
      input.chart as Record<string, unknown>,
      input.start,
      input.days,
      stepHours,
      timezone
    );

    // 1. Check cache for a valid (non-expired) entry.
    const lookup = lookupCache(cacheKey);
    if (lookup && !lookup.expired) {
      return withCacheHeaders(Response.json(lookup.entry.data), 'HIT', cacheKey);
    }

    // 2. Expired entry exists: serve stale while revalidating in the background.
    if (lookup) {
      if (!getInflight(cacheKey)) {
        // Fire-and-forget revalidation; if it succeeds, cache will be updated.
        const revalidate = (async () => {
          try {
            const response = await postStarluck('forecast', {
              natal_chart: input.chart,
              timezone,
              start_date: input.start,
              days: input.days,
              step_hours: stepHours,
            });
            if (!response.ok) {
              throw new StarluckHttpError(response.status);
            }
            const data = await response.json();
            setCacheEntry(cacheKey, data);
          } catch {
            // background revalidation failure — stale data already served.
          } finally {
            clearInflight(cacheKey);
          }
        })();
        setInflight(cacheKey, revalidate);
        revalidate.catch(() => {});
      }
      return withCacheHeaders(Response.json(lookup.entry.data), 'STALE', cacheKey);
    }

    // 3. No cache entry: dedupe concurrent requests via inflight map.
    const existing = getInflight(cacheKey);
    if (existing) {
      try {
        const data = await existing;
        return withCacheHeaders(Response.json(data), 'MISS', cacheKey);
      } catch {
        // inflight shared fetch failed → fall through to a fresh fetch.
      }
    }

    // 4. Kick off a fresh fetch, caching the result on success.
    const promise = (async () => {
      try {
        const response = await postStarluck('forecast', {
          natal_chart: input.chart,
          timezone,
          start_date: input.start,
          days: input.days,
          step_hours: stepHours,
        });
        if (!response.ok) {
          throw new StarluckHttpError(response.status);
        }
        const data = await response.json();
        setCacheEntry(cacheKey, data);
        return data;
      } catch (error) {
        // surface Starluck HTTP errors as 502; other errors become 500.
        if (error instanceof StarluckHttpError) {
          console.error(`Starluck forecast request failed: HTTP ${error.status}`);
          throw error;
        }
        console.error('Unable to fetch transit forecast:', error);
        throw new Error('Unable to load transits.');
      } finally {
        clearInflight(cacheKey);
      }
    })();

    setInflight(cacheKey, promise);

    // Await the promise — if there was an existing inflight, it's the same promise.
    const data = await promise;
    return withCacheHeaders(Response.json(data), 'MISS', cacheKey);
  } catch (error) {
    if (error instanceof StarluckHttpError) {
      console.error(`Starluck forecast request failed: HTTP ${error.status}`);
      return Response.json({ error: `Transit forecast failed (API HTTP ${error.status}).` }, { status: 502 });
    }
    console.error('Unable to fetch transit forecast:', error);
    return Response.json({ error: 'Unable to load transits. Check the API and server logs.' }, { status: 500 });
  }
};