// Canonical tab identifiers used in the URL and in application state.
export type CanonicalTab = 'chart' | 'calendar' | 'transits' | 'settings';

export const CANONICAL_TABS: readonly CanonicalTab[] = ['chart', 'calendar', 'transits', 'settings'];

export function isCanonicalTab(value: unknown): value is CanonicalTab {
  return typeof value === 'string' && (CANONICAL_TABS as readonly string[]).includes(value);
}

// Tabs that used to exist and now resolve to a surviving tab. Old URLs and
// session values keep working instead of falling back to the chart.
export const LEGACY_TAB_ALIASES: Readonly<Record<string, CanonicalTab>> = {
  people: 'calendar',
};

export function resolveLegacyTab(value: unknown): CanonicalTab | null {
  if (typeof value !== 'string') return null;
  return LEGACY_TAB_ALIASES[value] ?? null;
}

// The observation place: a resolved GeoNames city.
export interface ObservationPlace {
  id: string;          // GeoNames city ID, e.g. '5128581'
  label: string;       // human-readable, e.g. 'New York City'
  latitude: number;
  longitude: number;
  timezone: string;    // IANA, e.g. 'America/New_York'
}

// One shared observation, stored and compared in UTC.
export interface Observation {
  instantUtc: string;            // ISO instant, e.g. '2026-12-07T19:30:00Z'
  place: ObservationPlace | null;
}

// Person identity is the PocketBase record ID.
export interface PersonId {
  id: string; // PocketBase record ID
}

export interface ChartSelection { personId: string | null; }
export interface PeopleSelection { personIds: string[]; }  // canonical order = PocketBase order

export interface SelectionState {
  chart: ChartSelection;
  people: PeopleSelection;
}

// DOM id mapping (canonical tab -> DOM button id)
// The tab bar derives the panel id by stripping a trailing '-tab', so the
// button id must be the canonical tab id plus '-tab'.
export const TAB_DOM_IDS: Record<CanonicalTab, string> = {
  chart: 'chart-tab',
  calendar: 'calendar-tab',
  transits: 'transits-tab',
  settings: 'settings-tab',
};

// Session key constants (names passed to getSession/setSession; sessionKey() adds the user namespace)
export const SESSION_KEY_TAB = 'tab';
export const SESSION_KEY_INSTANT_UTC = 'observation.instantUtc';
export const SESSION_KEY_PLACE_ID = 'observation.placeId';
export const SESSION_KEY_CHART_PERSON_ID = 'selection.chartPersonId';
export const SESSION_KEY_PEOPLE_PERSON_IDS = 'selection.peoplePersonIds';
export const SESSION_KEY_SELECTIONS = 'selections';

// Fallback place - hardcoded GeoNames ID for New York City
export const FALLBACK_PLACE_ID = '5128581';