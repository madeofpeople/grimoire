// The People tab's person list. PocketBase is the source of truth for
// authenticated users; localStorage is the cache and fallback for
// unauthenticated users. Placeholder entries seed the list while nothing
// has been saved yet.

import Alpine from 'alpinejs';
import { people as configPeople, type Person } from '../lib/people';
import { storageKey } from '../lib/pb';
import {
  createPerson,
  deletePersonRecord,
  fetchPeople,
  isPbAuthenticated,
  updatePersonRecord,
} from '../lib/pb-people';

const STORAGE_KEY = storageKey('people');

interface StoredPerson extends Person {
  pbId?: string;
}

function isPerson(value: unknown): value is StoredPerson {
  return typeof value === 'object' && value !== null &&
    ['name', 'birth_date', 'birth_time', 'birth_city', 'birth_city_id'].every((key) =>
      typeof (value as Record<string, unknown>)[key] === 'string');
}

function loadLocal(): StoredPerson[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [...configPeople];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Stored people is not an array.');
    return parsed.filter(isPerson).map((person) => {
      if (person.birth_city_id === '2643743' && (person.birth_city_tz === undefined || person.birth_lat === undefined)) {
        return { ...person, birth_city_tz: person.birth_city_tz ?? 'Europe/London', birth_lat: person.birth_lat ?? 51.5074, birth_lon: person.birth_lon ?? -0.1278 };
      }
      return person;
    });
  } catch (error) {
    console.error('Unable to read stored people:', error);
    return [...configPeople];
  }
}

function saveLocal(people: StoredPerson[]): string | null {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(people));
    return null;
  } catch (error) {
    return `Unable to save to browser storage: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function backfillGeo(people: StoredPerson[]): void {
  for (const person of people) {
    if (person.birth_city_tz !== undefined && person.birth_lat !== undefined && person.birth_lon !== undefined) continue;
    fetch(`/api/cities?id=${encodeURIComponent(person.birth_city_id)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((city) => {
        if (!city) return;
        const store = Alpine.store('peopleList') as PeopleListStore | undefined;
        if (!store) return;
        const target = store.people.find((item: StoredPerson) => item.name === person.name);
        if (!target) return;
        target.birth_city_tz = target.birth_city_tz ?? city.timezone;
        target.birth_lat = target.birth_lat ?? city.latitude;
        target.birth_lon = target.birth_lon ?? city.longitude;
        saveLocal(store.people);
      })
      .catch(() => {});
  }
}

// Replace local data with PocketBase data (only if PocketBase has records).
async function syncFromPb(): Promise<void> {
  if (!isPbAuthenticated()) return;
  try {
    const records = await fetchPeople();
    if (records.length === 0) return; // Keep whatever is in localStorage
    const store = Alpine.store('peopleList') as PeopleListStore | undefined;
    if (!store) return;
    const people = records.map((r) => ({ ...r, pbId: r.id } as StoredPerson));
    store.people = people;
    saveLocal(people);
    backfillGeo(people);

    // (Re)seed filters for any new people.
    const filters = personFilters();
    for (const person of people) {
      filters.people[person.name] = filters.people[person.name] ?? false;
    }
  } catch (error) {
    console.error('Unable to load people from PocketBase:', error);
  }
}

function personFilters() {
  return Alpine.store('peopleFilters') as { people: Record<string, boolean> };
}

export interface PeopleListStore {
  people: StoredPerson[];
  editing: boolean;
  add(person: Person): string | null;
  update(originalName: string, person: Person): string | null;
  remove(name: string): void;
  selectAll(on: boolean): void;
}

export function registerPeopleStore() {
  const people = loadLocal();
  backfillGeo(people);

  Alpine.store('peopleList', {
    people,
    editing: false,

    // Returns an error message, or null on success. New people start checked.
    add(person: Person): string | null {
      const store = Alpine.store('peopleList') as PeopleListStore;
      if (store.people.some((item: StoredPerson) => item.name === person.name)) {
        return 'A person with that name already exists.';
      }
      const next = [...store.people, person];
      const failure = saveLocal(next);
      if (failure) return failure;
      store.people = next;
      personFilters().people[person.name] = true;

      if (isPbAuthenticated()) {
        createPerson(person).then((record) => {
          const updated = Alpine.store('peopleList') as PeopleListStore;
          const idx = updated.people.findIndex((item: StoredPerson) => item.name === person.name);
          if (idx !== -1) {
            const next = [...updated.people];
            next[idx] = { ...next[idx], pbId: record.id };
            updated.people = next;
            saveLocal(next);
          }
        }).catch((error) => {
          console.error('Unable to save person to PocketBase:', error);
        });
      }
      return null;
    },

    // Returns an error message, or null on success.
    update(originalName: string, person: Person): string | null {
      const store = Alpine.store('peopleList') as PeopleListStore;
      const index = store.people.findIndex((item: StoredPerson) => item.name === originalName);
      if (index === -1) return 'That person no longer exists.';
      if (person.name !== originalName && store.people.some((item: StoredPerson) => item.name === person.name)) {
        return 'A person with that name already exists.';
      }
      const next = [...store.people];
      next[index] = person;
      const failure = saveLocal(next);
      if (failure) return failure;
      store.people[index] = person;

      if (isPbAuthenticated() && store.people[index].pbId) {
        updatePersonRecord(store.people[index].pbId!, person).catch((error) => {
          console.error('Unable to update person in PocketBase:', error);
        });
      }

      if (person.name !== originalName) {
        const filters = personFilters();
        filters.people[person.name] = filters.people[originalName] ?? false;
        delete filters.people[originalName];
        const chartPerson = Alpine.store('chartPerson') as { name: string } | undefined;
        if (chartPerson?.name === originalName) chartPerson.name = person.name;
      }
      return null;
    },

    remove(name: string) {
      const store = Alpine.store('peopleList') as PeopleListStore;
      const target = store.people.find((item: StoredPerson) => item.name === name);
      const next = store.people.filter((item: StoredPerson) => item.name !== name);
      const failure = saveLocal(next);
      if (failure) {
        console.error(failure);
        return;
      }
      store.people = next;
      delete personFilters().people[name];

      if (isPbAuthenticated() && target?.pbId) {
        deletePersonRecord(target.pbId).catch((error) => {
          console.error('Unable to delete person from PocketBase:', error);
        });
      }
    },

    selectAll(on: boolean) {
      const store = Alpine.store('peopleList') as PeopleListStore;
      const filters = personFilters();
      for (const person of store.people) filters.people[person.name] = on;
    },
  } satisfies PeopleListStore);

  // Async: replace local data with PocketBase data if available.
  void syncFromPb();

  const filters = personFilters();
  for (const person of people) filters.people[person.name] = false;
}

function storePeople(): StoredPerson[] {
  return (Alpine.store('peopleList') as PeopleListStore).people;
}

export function peopleList(): Person[] {
  return storePeople();
}

// Cache key that changes whenever the person's birth data changes.
export function personKey(person: Person) {
  return `${person.name}|${person.birth_date}|${person.birth_time}|${person.birth_city_id}`;
}
