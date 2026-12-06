// The People tab's person list. Browser storage is the source of truth; the
// config placeholders only seed it while nothing has been saved yet.

import Alpine from 'alpinejs';
import { people as configPeople, type Person } from '../lib/people';
import { storageKey } from '../lib/pb';

const STORAGE_KEY = storageKey('people');

function isPerson(value: unknown): value is Person {
  return typeof value === 'object' && value !== null &&
    ['name', 'date', 'time', 'place', 'cityId'].every((key) =>
      typeof (value as Record<string, unknown>)[key] === 'string');
}

function load(): Person[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [...configPeople];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Stored people is not an array.');
    return parsed.filter(isPerson).map((person) => {
      if (person.cityId === '2643743' && (person.tz === undefined || person.lat === undefined)) {
        return { ...person, tz: person.tz ?? 'Europe/London', lat: person.lat ?? 51.5074, lon: person.lon ?? -0.1278 };
      }
      return person;
    });
  } catch (error) {
    console.error('Unable to read stored people:', error);
    return [...configPeople];
  }
}

function save(people: Person[]): string | null {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(people));
    return null;
  } catch (error) {
    return `Unable to save to browser storage: ${error instanceof Error ? error.message : String(error)}`;
  }
}

export interface PeopleListStore {
  people: Person[];
  editing: boolean;
  add(person: Person): string | null;
  update(originalName: string, person: Person): string | null;
  remove(name: string): void;
  selectAll(on: boolean): void;
}

function personFilters() {
  return Alpine.store('peopleFilters') as { people: Record<string, boolean> };
}

export function registerPeopleStore() {
  const people = load();
  // Backfill tz/lat/lon for people saved before those fields existed.
  for (const person of people) {
    if (person.tz !== undefined && person.lat !== undefined && person.lon !== undefined) continue;
    fetch(`/api/cities?id=${encodeURIComponent(person.cityId)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((city) => {
        if (!city) return;
        const store = Alpine.store('peopleList') as PeopleListStore | undefined;
        if (!store) return;
        const target = store.people.find((item: Person) => item.name === person.name);
        if (!target) return;
        target.tz = target.tz ?? city.timezone;
        target.lat = target.lat ?? city.latitude;
        target.lon = target.lon ?? city.longitude;
        save(store.people);
      })
      .catch(() => {});
  }
  Alpine.store('peopleList', {
    people,
    editing: false,

    // Returns an error message, or null on success. New people start checked.
    add(person: Person): string | null {
      if (this.people.some((item: Person) => item.name === person.name)) {
        return 'A person with that name already exists.';
      }
      const failure = save([...this.people, person]);
      if (failure) return failure;
      this.people.push(person);
      personFilters().people[person.name] = true;
      return null;
    },

    // Returns an error message, or null on success.
    update(originalName: string, person: Person): string | null {
      const index = (this.people as Person[]).findIndex((item) => item.name === originalName);
      if (index === -1) return 'That person no longer exists.';
      if (person.name !== originalName && this.people.some((item: Person) => item.name === person.name)) {
        return 'A person with that name already exists.';
      }
      const next = [...this.people as Person[]];
      next[index] = person;
      const failure = save(next);
      if (failure) return failure;
      this.people[index] = person;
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
      const next = (this.people as Person[]).filter((item) => item.name !== name);
      const failure = save(next);
      if (failure) {
        console.error(failure);
        return;
      }
      this.people = next;
      delete personFilters().people[name];
    },

    selectAll(on: boolean) {
      const filters = personFilters();
      for (const person of this.people as Person[]) filters.people[person.name] = on;
    },
  } satisfies PeopleListStore);

  const filters = personFilters();
  for (const person of people) filters.people[person.name] = false;
}

export function peopleList(): Person[] {
  return (Alpine.store('peopleList') as PeopleListStore).people;
}

// Cache key that changes whenever the person's birth data changes.
export function personKey(person: Person) {
  return `${person.name}|${person.date}|${person.time}|${person.cityId}`;
}
