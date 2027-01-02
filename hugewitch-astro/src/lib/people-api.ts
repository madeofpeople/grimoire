// Shared helpers for the people API routes and the people fragment pages.

import type { serverPb } from './pb-server';
import { cityLabel, getCityIndex } from './cities';
import { formatPeopleCsv } from './people-csv';
import { personFromRecord } from './people';
import { pathWithParams } from './url-params';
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
    const person = personFromRecord(record);
    const city = person.birth_city_id ? cities.get(person.birth_city_id) : undefined;
    // "City, Region, Country" — the label the date wheel's location field
    // shows, so the bulk editor's select reads the same.
    return city ? { ...person, birth_city_label: cityLabel(city) } : person;
  });
}

/**
 * Render the people list as the settings CSV text field. The place label was
 * rebuilt from GeoNames when the list loaded, so an export can be pasted
 * straight back in.
 */
export function peopleCsvText(people: PeopleFragmentPerson[]): string {
  return formatPeopleCsv(people.map((person) => ({
    name: person.name,
    birth_date: person.birth_date ?? '',
    birth_time: person.birth_time ?? '',
    birth_city: person.birth_city_label ?? person.birth_city ?? '',
  })));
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
  return pathWithParams(current, { people: ids.join(',') });
}

export function withPersonParam(current: URL, id: string | null): string {
  return pathWithParams(current, { person: id || null });
}

// Mutations return 204 and fire `people:refresh`; the lists re-fetch their
// fragments from /fragments/people-list and /fragments/people-table, and the
// client cache (which feeds the calendars) reloads.
export function refreshResponse(): Response {
  return new Response(null, { status: 204, headers: { 'HX-Trigger': 'people:refresh' } });
}
