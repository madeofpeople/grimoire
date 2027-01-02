// Canonical tab identifiers used in the URL and in application state.
export type CanonicalTab = 'chart' | 'calendar' | 'transits' | 'search' | 'settings';

export const CANONICAL_TABS: readonly CanonicalTab[] = ['chart', 'calendar', 'transits', 'search', 'settings'];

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

// Chart sub-views on the Chart tab: natal, transits in natal houses, biwheel,
// the transiting-body trail (motion over the selected window), the ephemeris
// grid for that window, and the natal tables.
export type ChartType = 'natal' | 'transit' | 'biwheel' | 'trail' | 'ephemeris' | 'table';

export const CHART_TYPES: readonly ChartType[] = ['natal', 'transit', 'biwheel', 'trail', 'ephemeris', 'table'];

export const DEFAULT_CHART_TYPE: ChartType = 'biwheel';

export function isChartType(value: unknown): value is ChartType {
  return typeof value === 'string' && (CHART_TYPES as readonly string[]).includes(value);
}

// The observation place: a resolved GeoNames city.
export interface ObservationPlace {
  id: string;          // GeoNames city ID, e.g. '5128581'
  label: string;       // human-readable, e.g. 'New York City'
  latitude: number;
  longitude: number;
  timezone: string;    // IANA, e.g. 'America/New_York'
}

// The application lifecycle.
export enum AppLifecycle {
  BOOTSTRAPPING = 'BOOTSTRAPPING',
  READY = 'READY',
}

// One shared observation, stored and compared in UTC.
export interface Observation {
  instantUtc: string;            // ISO instant, e.g. '2026-12-07T19:30:00Z'
  place: ObservationPlace | null;
}

// DOM id mapping (canonical tab -> DOM button id)
export const TAB_DOM_IDS: Record<CanonicalTab, string> = {
  chart: 'chart-tab',
  calendar: 'calendar-tab',
  transits: 'transits-tab',
  search: 'search-tab',
  settings: 'settings-tab',
};

// Fallback place - hardcoded GeoNames ID for New York City
export const FALLBACK_PLACE_ID = '5128581';
