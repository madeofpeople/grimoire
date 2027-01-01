// Resolve a person's natal chart, cached on the PocketBase record.
//
// Starluck is a calculator, not the database: on a cache miss the server calls
// Starluck natal and stores the result on the person record. Both /api/chart
// and /api/transits read a person's chart through here.

import type PocketBase from 'pocketbase';
import { getCities } from './cities';
import { computeNatalChart, NatalChartError } from './natal-chart-service';

export interface ChartPerson {
  id: string;
  name: string;
  birth_date: string;
  birth_time: string;
  birth_city: string;
  birth_city_id: string;
  birth_city_tz?: string;
  birth_lat?: number;
  birth_lon?: number;
  color?: string;
}

export interface PersonChart {
  person: ChartPerson;
  chart: Record<string, unknown>;
}

/** A chart failure that maps to an HTTP status. */
export class ChartError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function toPerson(record: Record<string, unknown>): ChartPerson {
  return {
    id: record.id as string,
    name: record.Name as string,
    birth_date: record.birth_date as string,
    birth_time: record.birth_time as string,
    birth_city: record.birth_city as string,
    birth_city_id: record.birth_city_id as string,
    birth_city_tz: (record.birth_city_tz as string) ?? undefined,
    birth_lat: (record.birth_lat as number) ?? undefined,
    birth_lon: (record.birth_lon as number) ?? undefined,
    color: (record.color as string) || undefined,
  };
}

export async function loadPersonChart(pb: PocketBase, personId: string): Promise<PersonChart> {
  const record = await pb.collection('people').getOne(personId);
  const person = toPerson(record);
  const birthHash = `${person.birth_date}|${person.birth_time}|${person.birth_city_id}`;

  if (record.chart && record.chart_birth_hash === birthHash) {
    return { person, chart: record.chart as Record<string, unknown> };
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
      city.longitude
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
