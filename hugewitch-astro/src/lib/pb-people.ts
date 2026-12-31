// PocketBase service for the people list. Mirrors the Person shape and adds
// the PocketBase record id so updates/deletes can target the right record.
// Requires the "people" collection to exist in PocketBase (see setup notes
// below). Falls back to localStorage when the user isn't authenticated.
// PocketBase field names: Name, birth_date, birth_time, birth_city,
// birth_city_id, birth_city_tz, birth_lat, birth_lon, color, user.

import { pb } from './pb';
import { DEFAULT_PERSON_COLOR, type Person } from './people';

export interface PeopleRecord extends Person {
  id: string;
  created: string;
  updated: string;
}

function toPerson(record: unknown): PeopleRecord {
  const r = record as Record<string, unknown>;
  return {
    id: r.id as string,
    created: r.created as string,
    updated: r.updated as string,
    name: r.Name as string,
    birth_date: r.birth_date as string,
    birth_time: r.birth_time as string,
    birth_city: r.birth_city as string,
    birth_city_id: r.birth_city_id as string,
    birth_city_tz: (r.birth_city_tz as string) ?? undefined,
    birth_lat: (r.birth_lat as number) ?? undefined,
    birth_lon: (r.birth_lon as number) ?? undefined,
    color: (r.color as string) || DEFAULT_PERSON_COLOR,
  };
}

export async function fetchPeople(): Promise<PeopleRecord[]> {
  // The PocketBase rules already scope "people" to the signed-in owner, but
  // the filter is sent explicitly as well: it makes the intent obvious and
  // keeps the request correct if the rules are ever relaxed.
  const userId = pb.authStore.record?.id;
  if (!userId) return [];

  const records = await pb.collection('people').getFullList(200, {
    filter: `user = "${userId}"`,
    sort: 'created',
  });
  return records.map(toPerson);
}

export async function createPerson(person: Person): Promise<PeopleRecord> {
  const record = await pb.collection('people').create({
    Name: person.name,
    birth_date: person.birth_date,
    birth_time: person.birth_time,
    birth_city: person.birth_city,
    birth_city_id: person.birth_city_id,
    birth_city_tz: person.birth_city_tz ?? null,
    birth_lat: person.birth_lat ?? null,
    birth_lon: person.birth_lon ?? null,
    color: person.color ?? DEFAULT_PERSON_COLOR,
    user: pb.authStore.record?.id ?? null,
  });
  return toPerson(record);
}

export async function updatePersonRecord(id: string, person: Person): Promise<PeopleRecord> {
  // Use unique requestKey to prevent PocketBase SDK auto-cancellation
  // when multiple updates happen in quick succession
  const record = await pb.collection('people').update(id, {
    Name: person.name,
    birth_date: person.birth_date,
    birth_time: person.birth_time,
    birth_city: person.birth_city,
    birth_city_id: person.birth_city_id,
    birth_city_tz: person.birth_city_tz ?? null,
    birth_lat: person.birth_lat ?? null,
    birth_lon: person.birth_lon ?? null,
    color: person.color ?? DEFAULT_PERSON_COLOR,
  }, {
    requestKey: `person-update-${id}-${Date.now()}`,
  });
  return toPerson(record);
}

export async function deletePersonRecord(id: string): Promise<void> {
  await pb.collection('people').delete(id);
}

export function isPbAuthenticated(): boolean {
  return pb.authStore.isValid && !!pb.authStore.record;
}

// Cache the full natal chart in PocketBase so it can be reused without
// hitting Starluck again. A chart cache failure must not prevent the
// person from being saved.
export async function cacheNatalChart(person: Person): Promise<void> {
  const userId = pb.authStore.record?.id;
  if (!userId) return Promise.resolve();
  const natalCacheKey = `${person.id}|${person.birth_date}|${person.birth_time}|${person.birth_city_id}`;
  const cached = await pb.collection('natal_cache').get(natalCacheKey).catch(() => null);
  if (cached) return Promise.resolve();
  const chartResult = await postJson('/api/chart', { birth_date: person.birth_date, birth_time: person.birth_time, birth_city_id: person.birth_city_id });
  await pb.collection('natal_cache').create({
    key: natalCacheKey,
    chart: JSON.stringify(chartResult.chart),
    tz: chartResult.location?.tz ?? ''
  });
  return Promise.resolve();
}
