// Resolve a person's natal chart, cached on the PocketBase record.
//
// Kerykeion is a calculator, not the database: on a cache miss the server calls
// Kerykeion natal and stores the result on the person record. Both /api/chart
// and /api/transits read a person's chart through here.

import type PocketBase from 'pocketbase';
import { getCities } from './cities';
import { computeNatalChart, NatalChartError } from './natal-chart-service';
import { personFromRecord, type PersonRecord } from './people';
import { DEFAULT_HOUSE_SYSTEM, type HouseSystem } from './house-system';
import type { KerykeionChart } from '../types/chart';

export interface PersonChart {
  person: PersonRecord;
  chart: KerykeionChart;
}

/** A chart failure that maps to an HTTP status. */
export class ChartError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function loadPersonChart(
  pb: PocketBase,
  personId: string,
  houseSystem: HouseSystem = DEFAULT_HOUSE_SYSTEM,
): Promise<PersonChart> {
  const record = await pb.collection('people').getOne(personId);
  const person = personFromRecord(record);
  // Versioned so a chart shape change (e.g. added patterns) invalidates the
  // chart cached on the person record.
  const birthHash = `v2|${person.birth_date}|${person.birth_time}|${person.birth_city_id}|${houseSystem}`;

  if (record.chart && record.chart_birth_hash === birthHash) {
    return { person, chart: record.chart as KerykeionChart };
  }

  const city = (await getCities()).find((item) => item.id === person.birth_city_id);
  if (!city) {
    throw new ChartError(400, 'Please choose a city from the search results.');
  }

  try {
    const chart = await computeNatalChart(
      person.birth_date,
      person.birth_time,
      city.timezone,
      city.latitude,
      city.longitude,
      houseSystem,
    );

    // Cache the chart on the person record. A cache write failure must not
    // prevent returning the chart.
    try {
      await pb.collection('people').update(personId, { chart, chart_birth_hash: birthHash });
    } catch (error) {
      console.error('Unable to cache natal chart on person record:', error);
    }

    return { person, chart };
  } catch (error) {
    if (error instanceof NatalChartError) {
      throw new ChartError(error.status, `Birth chart calculation failed (API HTTP ${error.status}).`);
    }
    throw error;
  }
}
