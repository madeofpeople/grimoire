// Client-side cache of the people records, fetched from the server.
//
// The people list markup is server-rendered via HTMX; this module only
// supplies the records the calendar needs (birth data, color) to request
// forecasts. It is a plain module cache, not an Alpine store.

import type { PersonRecord } from '../lib/people';
import { createStore } from '../lib/store';

const store = createStore<PersonRecord[]>([]);

let listening = false;

export function getPeople(): PersonRecord[] {
  return store.get();
}

export function subscribePeople(listener: () => void): () => void {
  return store.subscribe(listener);
}

// The server-rendered lists refresh themselves through HTMX, but this cache
// (which feeds the calendars) only changes when we reload it. Mutations
// dispatch `people:refresh` (add/edit/bulk) or `people:changed` (color pip,
// delete) on the body; both invalidate the cache here.
export function initPeopleData(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  const reload = () => {
    void loadPeople();
  };
  document.body.addEventListener('people:refresh', reload);
  document.body.addEventListener('people:changed', reload);
}

export async function loadPeople(): Promise<PersonRecord[]> {
  try {
    const response = await fetch('/api/people?format=json', { credentials: 'include' });
    if (!response.ok) return store.get();
    const data = (await response.json()) as { people?: PersonRecord[] };
    store.set(Array.isArray(data.people) ? data.people : []);
    return store.get();
  } catch (error) {
    console.error('Unable to load people:', error);
    return store.get();
  }
}

// Cache key that changes whenever the person's birth data changes.
export function personKey(person: PersonRecord): string {
  return `${person.id}|${person.birth_date}|${person.birth_time}|${person.birth_city_id}`;
}
