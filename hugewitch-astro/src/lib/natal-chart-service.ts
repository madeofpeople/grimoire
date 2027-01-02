// Natal chart computation.
//
// This service is a pure wrapper around the Kerykeion sidecar's natal endpoint.
// It does not handle caching or database updates; it only performs the computation.

import { postKerykeion } from './kerykeion';
import { DEFAULT_HOUSE_SYSTEM, HOUSE_SYSTEM_IDENTIFIERS, type HouseSystem } from './house-system';
import { wallToInstant, wallToInstantCompatible } from './observation-time';
import type { KerykeionChart } from '../types/chart';

/** Kerykeion responded with a non-2xx status: a 502-worthy upstream failure. */
export class NatalChartError extends Error {
  constructor(public status: number, message?: string) {
    super(message ?? `Kerykeion natal request failed: HTTP ${status}`);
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
): Promise<KerykeionChart> {
  const [year, month, day] = birth_date.split('-').map(Number);
  const [hour, minute] = birth_time.split(':').map(Number);
  const wall = { year, month, day, hour, minute, second: 0 };
  // Ambiguous autumn times resolve to the later UTC occurrence; a spring-forward
  // gap shifts forward to the first existing instant.
  const resolved = wallToInstant(wall, timezone);
  let instantUtc: string;
  if (resolved.ok) {
    instantUtc = resolved.instantUtc;
  } else {
    const shifted = wallToInstantCompatible(wall, timezone);
    if (!shifted.ok) {
      throw new NatalChartError(400, 'That local time does not exist in the selected timezone.');
    }
    instantUtc = shifted.instantUtc;
  }

  const natal = await postKerykeion('natal', {
    name: 'Chart',
    iso_utc_time: instantUtc,
    lat,
    lng: lon,
    tz_str: timezone,
    houses_system_identifier: HOUSE_SYSTEM_IDENTIFIERS[houseSystem],
  });

  if (!natal.ok) {
    throw new NatalChartError(natal.status);
  }

  return natal.json();
}
