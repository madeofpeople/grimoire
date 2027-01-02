// PocketBase service for the people list, read through the browser client.
// Returns an empty list when the user isn't authenticated.
// The record field names are mapped in personFromRecord (lib/people.ts).

import { pb } from './pb';
import { personFromRecord, type PersonRecord } from './people';

export async function fetchPeople(): Promise<PersonRecord[]> {
  // The PocketBase rules already scope "people" to the signed-in owner, but
  // the filter is sent explicitly as well: it makes the intent obvious and
  // keeps the request correct if the rules are ever relaxed.
  const userId = pb.authStore.record?.id;
  if (!userId) return [];

  const records = await pb.collection('people').getFullList(200, {
    filter: `user = "${userId}"`,
    sort: 'created',
  });
  return records.map((record) => personFromRecord(record));
}

export function isPbAuthenticated(): boolean {
  return pb.authStore.isValid && !!pb.authStore.record;
}
