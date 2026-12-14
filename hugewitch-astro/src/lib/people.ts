// People listed in the People tab. Placeholder entries for prototyping.
// birth_date: YYYY-MM-DD, birth_time: HH:MM (local birth time), birth_place: label shown in the
// list, birth_city_id: GeoNames id (search /api/cities?q=... to find one). 2643743 = London.
// id: PocketBase record ID — the canonical person identity (present in store, absent when creating)

export interface Person {
  id?: string;
  name: string;
  birth_date: string;
  birth_time: string;
  birth_city: string;
  birth_city_id: string;
  birth_city_tz?: string;
  birth_lat?: number;
  birth_lon?: number;
  color?: string;
}

export const DEFAULT_PERSON_COLOR = '#ff14af';

export const people: Person[] = [];