// Data assembly for the transits list fragment.
//
// Presentation belongs to the template (src/pages/fragments/transits.astro and
// src/components/transits/TransitPlanet.astro): formatting, glyphs, zebra
// striping and the retrograde/combust marks are all decided in the markup.
// This module supplies the domain data and the two groupings a template cannot
// express.

import type PocketBase from 'pocketbase';
import {
  DEFAULT_SPAN_MONTHS,
  MAX_ORB,
  MAX_SPAN_MONTHS,
  ORB_THRESHOLD,
  transitingPlanets,
} from './transit-config';
import { groupTransits, isSameBody, type TransitHit, type TransitSpan } from './transits';
import { instantToWall, parseInstantToUtc } from './observation-time';
import { monthChunks, type WallDate } from './month-chunks';
import { buildPaddedUtcRange } from './utc-range';
import { getCities } from './cities';
import { ChartError, loadPersonChart } from './person-chart';
import { getForecast, StarluckHttpError } from './forecast-service';
import { parsePeopleFilters, defaultPeopleFilters, type PeopleFilterState } from './url-resolver';
import { parseHouseSystem, type HouseSystem } from './house-system';

export interface TransitsData {
  personName: string;
  timeZone: string;
  spans: TransitSpan[];
  spanMonths: number;
}

/** Either the data to render, or the one line the fragment shows instead. */
export type TransitsResult =
  | { ok: true; data: TransitsData }
  | { ok: false; message: string };

export interface PlanetSpans {
  planet: string;
  spans: TransitSpan[];
}

export interface AspectSpans {
  aspect: string;
  natal: string;
  spans: TransitSpan[];
}

/**
 * One accordion per transiting planet, in the configured planet order. Bodies
 * Starluck returns that are not in the order still show, after the known ones.
 */
export function groupByPlanet(spans: TransitSpan[]): PlanetSpans[] {
  const byPlanet = new Map<string, TransitSpan[]>();
  for (const span of spans) {
    const list = byPlanet.get(span.transit) ?? [];
    list.push(span);
    byPlanet.set(span.transit, list);
  }

  const known = transitingPlanets.map((planet) => planet.name);
  const order = known.filter((planet) => byPlanet.has(planet));
  for (const planet of byPlanet.keys()) {
    if (!known.includes(planet)) order.push(planet);
  }

  return order.map((planet) => ({ planet, spans: byPlanet.get(planet)! }));
}

/**
 * Rows grouped by aspect/natal, so the group header reads "trine Moon" and the
 * passes stay separate underneath.
 */
export function groupByAspect(spans: TransitSpan[]): AspectSpans[] {
  const byAspect = new Map<string, TransitSpan[]>();
  for (const span of spans) {
    const key = `${span.aspect}|${span.natal}`;
    const list = byAspect.get(key) ?? [];
    list.push(span);
    byAspect.set(key, list);
  }

  return [...byAspect].map(([key, groupSpans]) => {
    const [aspect, natal] = key.split('|');
    return { aspect, natal, spans: groupSpans };
  });
}

export interface TransitsParams {
  personId: string | null;
  instantUtc: string | null;
  placeId: string | null;
  spanMonths: number;
  orbLimit: number;
  openPlanets: Set<string>;
  filters: PeopleFilterState;
  houseSystem: HouseSystem;
}

function clamp(raw: string | null, fallback: number, min: number, max: number, round = false): number {
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  const clamped = Math.min(Math.max(value, min), max);
  return round ? Math.round(clamped) : clamped;
}

/**
 * Read the view state from the request URL, falling back to the page URL HTMX
 * sent. The controls write the URL and ask for a refresh, so the request
 * usually carries no parameters of its own.
 */
export function parseTransitsParams(requestUrl: URL, pageUrl: URL): TransitsParams {
  const param = (name: string) => requestUrl.searchParams.get(name) ?? pageUrl.searchParams.get(name);
  const rawFilters = param('transit_filters');

  return {
    personId: param('person'),
    instantUtc: parseInstantToUtc(param('date') ?? ''),
    placeId: param('place'),
    spanMonths: clamp(param('transit_span'), DEFAULT_SPAN_MONTHS, 1, MAX_SPAN_MONTHS, true),
    orbLimit: clamp(param('transit_orb'), MAX_ORB, 0, MAX_ORB),
    openPlanets: new Set(
      (param('transit_open') ?? '').split(',').map((name) => name.trim()).filter(Boolean),
    ),
    filters: rawFilters !== null ? parsePeopleFilters(rawFilters) : defaultPeopleFilters(),
    houseSystem: parseHouseSystem(param('house_system')),
  };
}

export async function loadTransitsData(
  pb: PocketBase,
  userId: string,
  params: TransitsParams,
): Promise<TransitsResult> {
  if (!params.personId) {
    return { ok: false, message: 'Choose a person to see their transits.' };
  }

  try {
    const instantUtc = params.instantUtc ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const city = params.placeId
      ? (await getCities()).find((item) => item.id === params.placeId)
      : undefined;
    const timeZone = city?.timezone ?? 'UTC';

    const { person, chart } = await loadPersonChart(pb, params.personId, params.houseSystem);

    const wall = instantToWall(instantUtc, timeZone);
    const start: WallDate = { year: wall.year, month: wall.month, day: wall.day };
    const chunks = monthChunks(start, params.spanMonths).map((chunk) =>
      buildPaddedUtcRange(chunk.localStart, chunk.localDays, timeZone),
    );

    // Sequential, not parallel: the server serializes Starluck forecast calls
    // anyway, so parallel chunks would only queue up behind each other. Each
    // chunk is a separate cache row, so a span crossing a month boundary stays
    // whole.
    const hits: TransitHit[] = [];
    for (const chunk of chunks) {
      const result = await getForecast(pb, userId, chart, chunk.utcStart, chunk.utcDays, 1, 'UTC');
      hits.push(...(result.transits as TransitHit[]));
    }

    const include = (hit: TransitHit) => {
      if (isSameBody(hit)) return false;
      if (!params.filters.natal[hit.natal]) return false;
      if (!params.filters.aspect[hit.aspect.toLowerCase()]) return false;
      if (hit.is_retrograde && !params.filters.motion.Retrograde) return false;
      if (!hit.is_retrograde && !params.filters.motion.Direct) return false;
      return true;
    };

    // Filter spans, not hits: a pass that never gets close to exact is hidden,
    // but the passes that remain keep their full bounds.
    const spans = groupTransits(hits, timeZone, include, ORB_THRESHOLD)
      .filter((span) => span.peakOrb <= params.orbLimit);

    if (spans.length === 0) {
      return { ok: false, message: 'No transits match the current filters in this window.' };
    }

    return {
      ok: true,
      data: { personName: person.name, timeZone, spans, spanMonths: params.spanMonths },
    };
  } catch (error) {
    if (error instanceof ChartError) {
      return { ok: false, message: error.message };
    }
    if (error instanceof StarluckHttpError) {
      console.error(`Starluck forecast request failed: HTTP ${error.status}`);
      return { ok: false, message: `Transit forecast failed (API HTTP ${error.status}).` };
    }
    console.error('Unable to load transits:', error);
    return { ok: false, message: 'Unable to load transits. Check the API and server logs.' };
  }
}
