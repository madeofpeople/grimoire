// Shared types for the people list fragments and the people API.

export interface PeopleFragmentPerson {
  id: string;
  name: string;
  color?: string;
  birth_date?: string;
  birth_time?: string;
  birth_city?: string;
  birth_city_id?: string;
  /** "City, Region, Country" for the birth city, as the date wheel shows it. */
  birth_city_label?: string;
}

export interface PeopleListOptions {
  mode: 'checkbox' | 'radio';
  selectedIds: string[];
  selectedPersonId?: string | null;
  /** DOM id prefix, so several lists can coexist (Chart tab, Transits tab). */
  idPrefix?: string;
}
