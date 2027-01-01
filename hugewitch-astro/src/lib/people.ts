// The Person shape shared by the people list, the bulk editor and the chart.
// birth_date: YYYY-MM-DD, birth_time: HH:MM (local birth time), birth_city: label shown in the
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
  /** "City, Region, Country" for the birth city, as the date wheel shows it. */
  birth_city_label?: string;
  color?: string;
}

export const DEFAULT_PERSON_COLOR = '#ff14af';