// The People tab's person list. PocketBase is the source of truth for
// authenticated users; localStorage is the cache and fallback for
// unauthenticated users. Placeholder entries seed the list while nothing
// has been saved yet.

import Alpine from 'alpinejs';
import { type Person } from '../lib/people';
import {
  cacheNatalChart,
  createPerson,
  deletePersonRecord,
  fetchPeople,
  isPbAuthenticated,
  updatePersonRecord,
} from '../lib/pb-people';
import { notify } from './notifications';

// Person in the store always has an id (PocketBase record ID)
interface StoredPerson extends Person {
  id: string;
}

// Result of loading people during the initialization barrier.
// The three cases are distinct: "signed out" is not an error, while a
// PocketBase failure means the URL people could not be validated.
export type PeopleLoadResult =
  | { status: 'ok'; people: { id: string; name: string }[] }
  | { status: 'signed-out' }
  | { status: 'failed'; error: unknown };

// Result of fetching people for the bulk adder, with explicit states
// for loading, success, and all error variants.
export type PeopleFetchResult =
  | { status: 'loading' }
  | { status: 'ok'; people: StoredPerson[] }
  | { status: 'signed-out' }
  | {
      status: 'failed';
      error: unknown;
      // True if at least one person was successfully loaded before the failure
      partial: boolean;
    }
  | {
      status: 'partial-error';
      error: unknown;
      // People that were successfully loaded before the error occurred
      loaded: StoredPerson[];
    };

// Fetch people from PocketBase and normalize them into StoredPerson[].
// Returns a result object with a status field indicating the outcome.
export async function fetchPeopleFromPb(): Promise<PeopleFetchResult> {
  if (!isPbAuthenticated()) {
    return { status: 'signed-out' };
  }

  try {
    const records = await fetchPeople();
    const people = records.map((r) => ({ ...r, id: r.id } as StoredPerson));
    return { status: 'ok', people };
  } catch (error) {
    // If we had people before, it's a partial error; otherwise it's a full failure
    // We can't know how many were loaded before, so we return partial: false
    return {
      status: 'failed',
      error,
      partial: false,
    };
  }
}

// Load profile default place for the initialization barrier.
// Returns null when unavailable or unset.
export async function loadProfileDefaultPlace(): Promise<string | null> {
  const { fetchDefaultObservationPlace } = await import('../lib/pb-profile');
  return fetchDefaultObservationPlace();
}

// Replace local data with PocketBase data (only if PocketBase has records).
// This is the core data acquisition function for the bulk adder.
// It returns a PeopleFetchResult so the presentation layer can show
// the appropriate state (loading, empty, partial-error, failure).
export async function syncFromPb(): Promise<PeopleFetchResult> {
  if (!isPbAuthenticated()) {
    notify('warning', 'Unable to restore people from URL: not signed in to PocketBase.');
    return { status: 'signed-out' };
  }

  try {
    const result = await fetchPeopleFromPb();
    if (result.status !== 'ok') {
      return result;
    }

    const store = Alpine.store('peopleList') as PeopleListStore | undefined;
    if (!store) return result;

    const people = result.people;
    store.people = people;
    // backfillGeo is now handled inline or can be called separately
    // For now, just store the people

    // (Re)seed filters for any new people (keyed by PB ID).
    const filters = personFilters();
    for (const person of people) {
      filters.people[person.id] = filters.people[person.id] ?? false;
    }

    return { status: 'ok', people };
  } catch (error) {
    console.error('Unable to load people from PocketBase:', error);
    notify('warning', 'Unable to restore people from URL: failed to load people from PocketBase.');
    return {
      status: 'failed',
      error,
      partial: false,
    };
  }
}

// backfillGeo remains a helper function (not exported) for geo completion
function backfillGeo(people: StoredPerson[]): void {
  for (const person of people) {
    if (person.birth_city_tz !== undefined && person.birth_lat !== undefined && person.birth_lon !== undefined) continue;
    fetch(`/api/cities?id=${encodeURIComponent(person.birth_city_id)}`, { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((city) => {
        if (!city) return;
        const store = Alpine.store('peopleList') as PeopleListStore | undefined;
        if (!store) return;
        const target = store.people.find((item: StoredPerson) => item.id === person.id);
        if (!target) return;
        target.birth_city_tz = target.birth_city_tz ?? city.timezone;
        target.birth_lat = target.birth_lat ?? city.latitude;
        target.birth_lon = target.birth_lon ?? city.longitude;
      })
      .catch(() => {});
  }
}

// Person filters store accessor
function personFilters() {
  return Alpine.store('peopleFilters') as { people: Record<string, boolean> };
}

// Updated PeopleListStore with explicit state for loading, error, and selection
export interface PeopleListStore {
  people: StoredPerson[];
  editing: boolean;
  loading: boolean;
  error: string | null;
  partialError: boolean;
  // Returns an error message, or null on success. New people start checked.
  // Async because it creates the PB record first, then adds with the real ID.
  add(person: Person): Promise<string | null>;
  // Update by ID; rename is just a name change on the same ID.
  update(id: string, person: Person): string | null;
  remove(id: string): void;
  selectAll(on: boolean): void;
}

// Initialize the people list store with proper default state
export function registerPeopleStore() {
  Alpine.store('peopleList', {
    people: [],
    editing: false,
    loading: false,
    error: null,

    // Returns an error message, or null on success. New people start checked.
    async add(person: Person): Promise<string | null> {
      const store = Alpine.store('peopleList') as PeopleListStore;
      if (store.people.some((item: StoredPerson) => item.name === person.name)) {
        return 'A person with that name already exists.';
      }
      if (!isPbAuthenticated()) return 'Please log in to save people.';

      // Create the PB record FIRST, then add with the real ID.
      try {
        const record = await createPerson(person);
        const newPerson: StoredPerson = { ...record, id: record.id };
        // Cache the full natal chart in PocketBase so it can be reused without
        // hitting Starluck again. A chart cache failure must not prevent the
        // person from being saved.
        void cacheNatalChart(person).catch((error) => {
          console.error('Unable to cache natal chart:', error);
        });
        const updated = Alpine.store('peopleList') as PeopleListStore;
        const next = [...updated.people, newPerson];
        updated.people = next;
        personFilters().people[newPerson.id] = true;
        // Selection change will trigger syncUrl() via the filter effect
        return null;
      } catch (error) {
        console.error('Unable to save person to PocketBase:', error);
        // Surface the reason. A bare "unable to save" gives no clue whether
        // the session expired, the record was rejected, or the network failed.
        const detail = error instanceof Error ? error.message : String(error);
        return `Unable to save person to PocketBase: ${detail}`;
      }
    },

    // Update by ID; rename is just a name change on the same ID.
    // Debounced to avoid PocketBase SDK auto-cancellation on rapid updates (e.g., color picker).
    update: (() => {
      const pending = new Map<string, NodeJS.Timeout>();
      return (id: string, person: Person): string | null => {
        const store = Alpine.store('peopleList') as PeopleListStore;
        const index = store.people.findIndex((item: StoredPerson) => item.id === id);
        if (index === -1) return 'That person no longer exists.';

        const existing = store.people[index];
        if (person.name !== existing.name && store.people.some((item: StoredPerson) => item.name === person.name)) {
          return 'A person with that name already exists.';
        }

        const next = [...store.people];
        next[index] = { ...existing, ...person, id: existing.id }; // Preserve ID
        store.people = next;

        // Only treat birth data as changed when the field is actually present
        // in the update payload (updates can be partial, e.g. color-only).
        const birthDataChanged =
          (person.birth_date !== undefined && person.birth_date !== existing.birth_date) ||
          (person.birth_time !== undefined && person.birth_time !== existing.birth_time) ||
          (person.birth_city_id !== undefined && person.birth_city_id !== existing.birth_city_id);

        if (isPbAuthenticated()) {
          // Debounce PocketBase update to avoid auto-cancellation
          const existingTimeout = pending.get(id);
          if (existingTimeout) clearTimeout(existingTimeout);
          pending.set(id, setTimeout(() => {
            pending.delete(id);
            updatePersonRecord(id, person).catch((error) => {
              console.error('Unable to update person in PocketBase:', error);
            });
            // Refresh the natal chart cache when birth data changes.
            if (birthDataChanged) {
              void cacheNatalChart(person).catch((error) => {
                console.error('Unable to refresh natal chart cache:', error);
              });
            }
          }, 300));
        }
        // Rename: filter key is by ID, so no change needed
        // Chart person store holds ID, so no change needed for selection
        return null;
        // Rename: filter key is by ID, so no change needed
        // Chart person store holds ID, so no change needed for selection
        return null;
      };
    })(),

    remove(id: string) {
      const store = Alpine.store('peopleList') as PeopleListStore;
      const target = store.people.find((item: StoredPerson) => item.id === id);
      const next = store.people.filter((item: StoredPerson) => item.id !== id);
      store.people = next;
      delete personFilters().people[id];

      if (isPbAuthenticated() && target?.id) {
        deletePersonRecord(target.id).catch((error) => {
          console.error('Unable to delete person from PocketBase:', error);
        });
      }
    },

    selectAll(on: boolean) {
      const store = Alpine.store('peopleList') as PeopleListStore;
      const filters = personFilters();
      for (const person of store.people) filters.people[person.id] = on;
    },
  } satisfies PeopleListStore);
}

function storePeople(): StoredPerson[] {
  return (Alpine.store('peopleList') as PeopleListStore).people;
}

export function peopleList(): (Person & { id: string })[] {
  return storePeople();
}

// Cache key that changes whenever the person's birth data changes.
// Keyed by PB ID + birth fields (birth data changes invalidate the chart cache).
export function personKey(person: Person & { id: string }) {
  return `${person.id}|${person.birth_date}|${person.birth_time}|${person.birth_city_id}`;
}