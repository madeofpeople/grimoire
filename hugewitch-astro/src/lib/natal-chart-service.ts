// Natal chart computation.
//
// This service is a pure wrapper around Starluck's natal endpoint.
// It does not handle caching or database updates; it only performs the computation.

import { postStarluck } from './starluck';
import { DEFAULT_HOUSE_SYSTEM, type HouseSystem } from './house-system';

/** Starluck responded with a non-2xx status: a 502-worthy upstream failure. */
export class NatalChartError extends Error {
  constructor(public status: number) {
    super(`Starluck natal request failed: HTTP ${status}`);
  }
}

/**
 * Computes a natal chart from raw birth data.
 * 
 * @param birth_date - YYYY-MM-DD
 * @param birth_time - HH:mm
 * @param timezone - IANA timezone name
 * @param lat - Latitude
 * @param lon - Longitude
 * @param houseSystem - House system (EQUAL | PLACIDUS | WHOLE)
 */
export async function computeNatalChart(
  birth_date: string,
  birth_time: string,
  timezone: string,
  lat: number,
  lon: number,
  houseSystem: HouseSystem = DEFAULT_HOUSE_SYSTEM,
): Promise<Record<string, unknown>> {
  const natal = await postStarluck('natal', {
    datetime_local: `${birth_date} ${birth_time}`,
    timezone,
    location: { lat, lon },
    house_system: houseSystem,
  });

  if (!natal.ok) {
    throw new NatalChartError(natal.status);
  }

  return natal.json();
}
