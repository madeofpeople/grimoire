// Bootstrap loaders for the people list.
//
// The people list is server-owned: PocketBase is the source of truth and the
// list markup is rendered by /fragments/people-list. There is no client-side
// peopleList store. This module only loads the people IDs during the
// initialization barrier so the URL resolver can validate ?people= / ?person=.

import { fetchPeople, isPbAuthenticated } from '../lib/pb-people';

// Result of loading people during the initialization barrier.
// The three cases are distinct: "signed out" is not an error, while a
// PocketBase failure means the URL people could not be validated.
export type PeopleLoadResult =
  | { status: 'ok'; people: { id: string; name: string }[] }
  | { status: 'signed-out' }
  | { status: 'failed'; error: unknown };

// Load the people list for the initialization barrier. Never throws: the
// three outcomes are distinct so the resolver can tell "signed out" from a
// PocketBase failure.
export async function loadPeopleSafely(): Promise<PeopleLoadResult> {
  if (!isPbAuthenticated()) {
    return { status: 'signed-out' };
  }
  try {
    const records = await fetchPeople();
    return {
      status: 'ok',
      people: records.map((record) => ({ id: record.id, name: record.name })),
    };
  } catch (error) {
    return { status: 'failed', error };
  }
}

// Load profile default place for the initialization barrier.
// Returns null when unavailable or unset.
export async function loadProfileDefaultPlace(): Promise<string | null> {
  const { fetchDefaultObservationPlace } = await import('../lib/pb-profile');
  return fetchDefaultObservationPlace();
}
