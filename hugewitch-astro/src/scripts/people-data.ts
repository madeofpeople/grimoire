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

export function getPeople(): PersonRecord[] {
  return _people;
}

export function subscribePeople(listener: () => void): () => void {
  _subscribers.add(listener);
  return () => {
    _subscribers.delete(listener);
  };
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
