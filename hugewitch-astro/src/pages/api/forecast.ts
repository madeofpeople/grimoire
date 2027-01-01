import type { APIRoute } from 'astro';
import type PocketBase from 'pocketbase';
import { postStarluck } from '../../lib/starluck';
import { requireUser } from '../../lib/pb-server';
import { isValidTimezone } from '../../lib/timezone';
import { buildCacheKey, hashChart } from '../../lib/forecast-key';

// Forecasts are cached in PocketBase, scoped to the owner. A forecast is fully
// determined by its inputs, so the key is a hash of those inputs and the
// payload is the transit list, stored verbatim.
const CACHE_COLLECTION = 'transit_cache';

// Starluck responded with a non-2xx status: a 502-worthy upstream failure,
// distinct from network/other errors which map to 500.
class StarluckHttpError extends Error {
  constructor(public status: number) {
    super(`Starluck forecast request failed: HTTP ${status}`);
  }
}

function withCacheHeaders(res: Response, status: 'HIT' | 'MISS', key: string): Response {
  res.headers.set('X-Cache', status);
  res.headers.set('X-Cache-Key', key);
  return res;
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

// A cache read must never fail the request: no row and an unavailable
// PocketBase both mean "compute it".
async function readCache(pb: PocketBase, userId: string, key: string): Promise<unknown[] | null> {
  try {
    const row = await pb
      .collection(CACHE_COLLECTION)
      .getFirstListItem(pb.filter('user = {:user} && key = {:key}', { user: userId, key }));
    return Array.isArray(row.hits) ? row.hits : null;
  } catch {
    return null;
  }
}

// Best-effort write. A unique-index violation on a concurrent miss is
// expected, and the response has already been computed.
async function writeCache(
  pb: PocketBase,
  userId: string,
  key: string,
  chart: Record<string, unknown>,
  start: string,
  days: number,
  stepHours: number,
  timezone: string,
  transits: unknown[]
): Promise<void> {
  try {
    await pb.collection(CACHE_COLLECTION).create({
      user: userId,
      key,
      natal_hash: hashChart(chart),
      window_start: start,
      timezone,
      days,
      step_hours: stepHours,
      hits: transits,
    });
  } catch {
    // Ignored: the caller already has the forecast.
  }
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
  const { pb, user } = auth;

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
    const chart = input.chart as Record<string, unknown>;

    // Hash before ensurePlanetHouses mutates the chart, so the key depends on
    // the inputs Starluck is given rather than on derived house numbers.
    const cacheKey = buildCacheKey(chart, input.start, input.days, stepHours, timezone);

    const cached = await readCache(pb, user.id, cacheKey);
    if (cached) {
      return withCacheHeaders(Response.json({ transits: cached }), 'HIT', cacheKey);
    }

    ensurePlanetHouses(chart);

    const response = await serializeForecast(() =>
      postStarluck('forecast', {
        natal_chart: chart,
        timezone,
        start_date: input.start,
        days: input.days,
        step_hours: stepHours,
      }),
    );
    if (!response.ok) {
      throw new StarluckHttpError(response.status);
    }

    const data = await response.json();
    const transits = Array.isArray(data?.transits) ? data.transits : [];

    await writeCache(pb, user.id, cacheKey, chart, input.start, input.days, stepHours, timezone, transits);

    return withCacheHeaders(Response.json({ transits }), 'MISS', cacheKey);
  } catch (error) {
    if (error instanceof StarluckHttpError) {
      console.error(`Starluck forecast request failed: HTTP ${error.status}`);
      return Response.json({ error: `Transit forecast failed (API HTTP ${error.status}).` }, { status: 502 });
    }
    console.error('Unable to fetch transit forecast:', error);
    return Response.json({ error: 'Unable to load transits. Check the API and server logs.' }, { status: 500 });
  }
};
