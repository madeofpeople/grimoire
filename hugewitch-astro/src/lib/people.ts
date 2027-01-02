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

/** A stored person: the Person shape plus the PocketBase record id. */
export interface PersonRecord extends Person {
  id: string;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * Map a PocketBase "people" record to the Person shape.
 *
 * The collection's field names are `Name`, `birth_date`, `birth_time`,
 * `birth_city`, `birth_city_id`, `birth_city_tz`, `birth_lat`, `birth_lon`,
 * `color`. This is the only place that knows them, so the client fetch, the
 * list fragments and the chart cannot drift apart.
 *
 * `birthCityLabel` is passed by the caller that has the GeoNames index: the
 * label is only shown where it can be resolved.
 */
export function personFromRecord(record: unknown, birthCityLabel?: string): PersonRecord {
  const r = record as Record<string, unknown>;
  return {
    id: r.id as string,
    name: r.Name as string,
    birth_date: text(r.birth_date) ?? '',
    birth_time: text(r.birth_time) ?? '',
    birth_city: text(r.birth_city) ?? '',
    birth_city_id: text(r.birth_city_id) ?? '',
    birth_city_tz: text(r.birth_city_tz),
    birth_lat: typeof r.birth_lat === 'number' ? r.birth_lat : undefined,
    birth_lon: typeof r.birth_lon === 'number' ? r.birth_lon : undefined,
    birth_city_label: birthCityLabel,
    color: text(r.color),
  };
}

/** The writable fields of a people record, keyed as PocketBase stores them. */
export interface PersonFields {
  Name?: string;
  birth_date?: string;
  birth_time?: string;
  birth_city?: string;
  birth_city_id?: string;
  birth_city_tz?: string;
  birth_lat?: number;
  birth_lon?: number;
  color?: string;
}

/**
 * Pick the writable people fields out of a request body. Only the values that
 * are present come back, so the same helper serves a create (every field) and
 * a patch (the changed fields).
 */
export function pickPersonFields(input: Record<string, unknown>): PersonFields {
  const fields: PersonFields = {};
  if (typeof input.name === 'string') fields.Name = input.name.trim();
  if (typeof input.birth_date === 'string') fields.birth_date = input.birth_date;
  if (typeof input.birth_time === 'string') fields.birth_time = input.birth_time;
  if (typeof input.birth_city === 'string') fields.birth_city = input.birth_city;
  if (typeof input.birth_city_id === 'string') fields.birth_city_id = input.birth_city_id;
  if (typeof input.birth_city_tz === 'string') fields.birth_city_tz = input.birth_city_tz;
  if (typeof input.birth_lat === 'number') fields.birth_lat = input.birth_lat;
  if (typeof input.birth_lon === 'number') fields.birth_lon = input.birth_lon;
  if (typeof input.color === 'string') fields.color = input.color;
  return fields;
}