// Shared helpers for the people API routes and the people fragment pages.

import type { serverPb } from './pb-server';
import { cityLabel, getCityIndex } from './cities';
import { formatPeopleCsv } from './people-csv';
import type { PeopleFragmentPerson } from '../types/people';

export async function loadPeople(
  pb: ReturnType<typeof serverPb>,
  userId: string,
): Promise<PeopleFragmentPerson[]> {
  const records = await pb.collection('people').getFullList(200, {
    filter: `user = "${userId}"`,
    sort: 'created',
  });
  const cities = await getCityIndex();
  return records.map((record) => {
    const cityId = (record.birth_city_id as string) || undefined;
    const city = cityId ? cities.get(cityId) : undefined;
    return {
      id: record.id as string,
      name: record.Name as string,
      color: (record.color as string) || undefined,
      birth_date: (record.birth_date as string) || undefined,
      birth_time: (record.birth_time as string) || undefined,
      birth_city: (record.birth_city as string) || undefined,
      birth_city_id: cityId,
      // "City, Region, Country" — the label the date wheel's location field
      // shows, so the bulk editor's select reads the same.
      birth_city_label: city ? cityLabel(city) : undefined,
    };
  });
}

/**
 * Render the people list as the settings CSV text field. The place label is
 * rebuilt from GeoNames so an export can be pasted straight back in.
 */
export async function peopleCsvText(people: PeopleFragmentPerson[]): Promise<string> {
  const byId = await getCityIndex();

  return formatPeopleCsv(people.map((person) => {
    const city = person.birth_city_id ? byId.get(person.birth_city_id) : undefined;
    return {
      name: person.name,
      birth_date: person.birth_date ?? '',
      birth_time: person.birth_time ?? '',
      birth_city: city ? cityLabel(city) : (person.birth_city ?? ''),
    };
  }));
}

export function parseSelection(values: string[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const value of values) {
    for (const part of value.split(',')) {
      const id = part.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export function withPeopleParam(current: URL, ids: string[]): string {
  const url = new URL(current.toString());
  url.searchParams.set('people', ids.join(','));
  return url.pathname + url.search;
}

export function withPersonParam(current: URL, id: string | null): string {
  const url = new URL(current.toString());
  if (id) {
    url.searchParams.set('person', id);
  } else {
    url.searchParams.delete('person');
  }
  return url.pathname + url.search;
}

// Mutations return 204 and fire `people:refresh`; the lists re-fetch their
// fragments from /fragments/people-list and /fragments/people-table, and the
// client cache (which feeds the calendars) reloads.
export function refreshResponse(): Response {
  return new Response(null, { status: 204, headers: { 'HX-Trigger': 'people:refresh' } });
}
