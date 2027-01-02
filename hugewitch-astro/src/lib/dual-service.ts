// Dual-chart aspects for the biwheel/transit wheel.
//
// The wheel is a snapshot at the observation instant, so its aspect lines come
// from Kerykeion's dual-chart aspect calculation, not from a 1-day forecast.

import { postKerykeion } from './kerykeion';
import type { KerykeionAspect, KerykeionChart } from '../types/chart';

export class KerykeionDualError extends Error {
  constructor(public status: number) {
    super(`Kerykeion dual request failed: HTTP ${status}`);
  }
}

function toNatal(chart: KerykeionChart) {
  return {
    name: chart.subject.name,
    iso_utc_time: chart.subject.iso_formatted_utc_datetime,
    lat: chart.subject.lat,
    lng: chart.subject.lng,
    tz_str: chart.subject.tz_str,
    houses_system_identifier: chart.subject.houses_system_identifier,
  };
}

export async function getDualAspects(
  natal: KerykeionChart,
  outer: KerykeionChart,
): Promise<KerykeionAspect[]> {
  const response = await postKerykeion('dual', { natal: toNatal(natal), outer: toNatal(outer) });
  if (!response.ok) {
    throw new KerykeionDualError(response.status);
  }
  const data = await response.json();
  return Array.isArray(data?.aspects) ? data.aspects : [];
}
