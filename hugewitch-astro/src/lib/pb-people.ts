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

export function isPbAuthenticated(): boolean {
  return pb.authStore.isValid && !!pb.authStore.record;
}
