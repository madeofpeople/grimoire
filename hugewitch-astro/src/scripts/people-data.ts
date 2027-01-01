// Client-side cache of the people records, fetched from the server.
//
// The people list markup is server-rendered via HTMX; this module only
// supplies the records the calendar needs (birth data, color) to request
// forecasts. It is a plain module cache, not an Alpine store.

import type { Person } from '../lib/people';

export interface PersonRecord extends Person {
  id: string;
}

let _people: PersonRecord[] = [];
const _subscribers = new Set<() => void>();
let _listening = false;

export function getPeople(): PersonRecord[] {
  return _people;
}

export function subscribePeople(listener: () => void): () => void {
  _subscribers.add(listener);
  return () => {
    _subscribers.delete(listener);
  };
}

// The server-rendered lists refresh themselves through HTMX, but this cache
// (which feeds the calendars) only changes when we reload it. Mutations
// dispatch `people:refresh` (add/edit/bulk) or `people:changed` (color pip,
// delete) on the body; both invalidate the cache here.
export function initPeopleData(): void {
  if (_listening || typeof document === 'undefined') return;
  _listening = true;
  const reload = () => {
    void loadPeople();
  };
  document.body.addEventListener('people:refresh', reload);
  document.body.addEventListener('people:changed', reload);
}

export async function loadPeople(): Promise<PersonRecord[]> {
  try {
    const response = await fetch('/api/people?format=json', { credentials: 'include' });
    if (!response.ok) return _people;
    const data = (await response.json()) as { people?: PersonRecord[] };
    _people = Array.isArray(data.people) ? data.people : [];
    for (const listener of _subscribers) listener();
    return _people;
  } catch (error) {
    console.error('Unable to load people:', error);
    return _people;
  }
}

// Cache key that changes whenever the person's birth data changes.
export function personKey(person: Person & { id: string }): string {
  return `${person.id}|${person.birth_date}|${person.birth_time}|${person.birth_city_id}`;
}
