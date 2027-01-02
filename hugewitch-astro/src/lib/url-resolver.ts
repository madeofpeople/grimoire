import { parseInstantToUtc, formatInstantUtc } from './observation-time';
import { type ObservationPlace } from './observation-place';
import { isCanonicalTab, resolveLegacyTab, isChartType, DEFAULT_CHART_TYPE, type CanonicalTab, type ChartType } from '../types/app-state';
import {
  URL_PARAM_TAB,
  URL_PARAM_DATE,
  URL_PARAM_PLACE,
  URL_PARAM_PERSON,
  URL_PARAM_PEOPLE,
  URL_PARAM_PEOPLE_FILTERS,
  URL_PARAM_HOUSE_SYSTEM,
  URL_PARAM_CHART_TYPE,
  URL_PEOPLE_SEPARATOR,
  type CanonicalUrlParam,
} from '../types/url';
import { FALLBACK_PLACE_ID } from '../types/app-state';
import { majorAspects, minorAspects, natalPoints } from './transit-config';
import { DEFAULT_HOUSE_SYSTEM, isHouseSystem, type HouseSystem } from './house-system';

/**
 * Calendar filter state for the People tab, carried in the URL as
 * ?people_filters=group:name,... (only enabled filters are listed).
 */
export interface PeopleFilterState {
  natal: Record<string, boolean>;
  aspect: Record<string, boolean>;
  motion: Record<string, boolean>;
  mundaneTransits: boolean;
  /** Show the full orb window for mundane rows instead of the peak day. */
  mundaneSpan: boolean;
}

export function defaultPeopleFilters(): PeopleFilterState {
  return {
    natal: Object.fromEntries(natalPoints.map((item) => [item.name, item.on])),
    aspect: Object.fromEntries([...majorAspects, ...minorAspects].map((item) => [item.name, item.on])),
    motion: { Direct: true, Retrograde: true },
    mundaneTransits: true,
    mundaneSpan: false,
  };
}

/**
 * Parse the ?people_filters value into a filter state. The value lists the
 * enabled filters; anything not listed is off. Unknown tokens are ignored.
 */
export function parsePeopleFilters(raw: string): PeopleFilterState {
  const state = defaultPeopleFilters();
  for (const group of ['natal', 'aspect', 'motion'] as const) {
    for (const name of Object.keys(state[group])) state[group][name] = false;
  }
  state.mundaneTransits = false;
  state.mundaneSpan = false;

  for (const token of raw.split(URL_PEOPLE_SEPARATOR).map((t) => t.trim()).filter(Boolean)) {
    if (token === 'mundaneTransits') {
      state.mundaneTransits = true;
      continue;
    }
    if (token === 'mundaneSpan') {
      state.mundaneSpan = true;
      continue;
    }
    const [group, ...rest] = token.split(':');
    const name = rest.join(':');
    if ((group === 'natal' || group === 'aspect' || group === 'motion') && name in state[group]) {
      state[group][name] = true;
    }
  }
  return state;
}

/**
 * Serialize a filter state into the ?people_filters value (enabled only).
 */
export function serializePeopleFilters(state: PeopleFilterState): string {
  const tokens: string[] = [];
  for (const group of ['natal', 'aspect', 'motion'] as const) {
    for (const [name, on] of Object.entries(state[group])) {
      if (on) tokens.push(`${group}:${name}`);
    }
  }
  if (state.mundaneTransits) tokens.push('mundaneTransits');
  if (state.mundaneSpan) tokens.push('mundaneSpan');
  return tokens.join(URL_PEOPLE_SEPARATOR);
}

/**
 * Set every named filter in a group at once (Select all / Unselect all).
 * Names outside the group are left untouched, so Major aspects and Minor
 * aspects can be bulk-set independently.
 */
export function setPeopleFilterGroup(
  raw: string | null,
  group: string,
  names: string[],
  checked: boolean,
): PeopleFilterState {
  const state = raw !== null ? parsePeopleFilters(raw) : defaultPeopleFilters();
  if (group === 'natal' || group === 'aspect' || group === 'motion') {
    for (const name of names) {
      if (name in state[group]) state[group][name] = checked;
    }
  }
  return state;
}

/**
 * Toggle one filter token, starting from the defaults when the raw value is
 * absent. Starting from an empty parse would turn off motion and every aspect
 * on the first toggle, which filters out every hit.
 */
export function togglePeopleFilter(
  raw: string | null,
  token: string,
  checked: boolean,
): PeopleFilterState {
  const state = raw !== null ? parsePeopleFilters(raw) : defaultPeopleFilters();

  if (token === 'mundaneTransits') {
    state.mundaneTransits = checked;
    return state;
  }

  if (token === 'mundaneSpan') {
    state.mundaneSpan = checked;
    return state;
  }

  const [group, ...rest] = token.split(':');
  const name = rest.join(':');
  if ((group === 'natal' || group === 'aspect' || group === 'motion') && name in state[group]) {
    state[group][name] = checked;
  }
  return state;
}

/**
 * Structured warning from the resolver.
 */
export interface ResolverWarning {
  parameter: CanonicalUrlParam;
  message: string;
}

/**
 * Input to the resolver.
 */
export interface ResolverInput {
  /** Raw query string, e.g. '?tab=people&date=...'. */
  search: string;
  /** Profile / Settings default place ID, or null when unavailable. */
  profileDefaultPlaceId?: string | null;
  /** Known PB people for the current user, in PocketBase order. Null when PB failed to load. */
  people: { id: string; name: string }[] | null;
  /** Resolves a GeoNames ID. null = unknown, undefined = lookup unavailable. */
  resolvePlace: (cityId: string) => Promise<ObservationPlace | null | undefined>;
  /** Current instant, used as the final date default. */
  now: string;
}

/**
 * Resolved application state from the URL.
 */
export interface ResolvedState {
  tab: CanonicalTab;
  instantUtc: string;
  /** True when the instant came from the URL; false when it fell back to `now`. */
  dateExplicit: boolean;
  placeId: string;
  peopleChartPersonId: string | null;
  peoplePersonIds: string[];
  peopleFilters?: PeopleFilterState;
  houseSystem: HouseSystem;
  chartType: ChartType;
  warnings: ResolverWarning[];
}

/**
 * Input to the canonical URL builder.
 */
export interface CanonicalUrlInput {
  tab: CanonicalTab;
  instantUtc: string;
  /** Write `date` only when the user explicitly set it; default true for callers that do not track it. */
  dateExplicit?: boolean;
  placeId: string;
  chartPersonId: string | null;
  peoplePersonIds: string[];
  peopleFilters?: PeopleFilterState;
  houseSystem?: HouseSystem;
  chartType?: ChartType;
}

/**
 * Resolve the application state from the URL and session.
 */
export async function resolveUrlState(input: ResolverInput): Promise<ResolvedState> {
  const params = new URLSearchParams(input.search);
  const warnings: ResolverWarning[] = [];

  // 1. Tab resolution
  const urlTab = params.get(URL_PARAM_TAB);
  let tab: CanonicalTab;
  if (urlTab && isCanonicalTab(urlTab)) {
    tab = urlTab;
  } else {
    const legacyTab = urlTab ? resolveLegacyTab(urlTab) : null;
    if (legacyTab) {
      // A removed tab (e.g. the duplicate People tab) resolves to its
      // replacement instead of dropping the user on the chart.
      tab = legacyTab;
      warnings.push({
        parameter: 'tab',
        message: `The "${urlTab}" tab was removed. Showing ${legacyTab === 'calendar' ? 'Calendar' : legacyTab}.`,
      });
    } else {
      if (urlTab) {
        warnings.push({
          parameter: 'tab',
          message: `Unknown tab "${urlTab}" in the URL. Showing chart.`,
        });
      }
      tab = 'chart';
    }
  }

  // 2. Date resolution
  const urlDate = params.get(URL_PARAM_DATE);
  let instantUtc: string;
  let dateExplicit = false;
  if (urlDate) {
    const parsed = parseInstantToUtc(urlDate);
    if (parsed) {
      instantUtc = parsed;
      dateExplicit = true;
    } else {
      warnings.push({
        parameter: 'date',
        message: `Invalid date "${urlDate}" in the URL. Using the saved date.`,
      });
      instantUtc = input.now;
    }
  } else {
    instantUtc = input.now;
  }

  // 3. Place resolution
  const urlPlace = params.get(URL_PARAM_PLACE);
  let placeId: string;

  if (urlPlace) {
    const lookup = await input.resolvePlace(urlPlace);
    if (lookup === undefined) {
      // Lookup unavailable - the place cannot be verified right now. Fall back
      // to the profile/fallback chain instead of keeping an unverified
      // URL value, which would otherwise be canonicalized and persisted as if
      // it had been confirmed.
      warnings.push({
        parameter: URL_PARAM_PLACE,
        message: `Could not verify place "${urlPlace}" in the URL. Using the default place instead.`,
      });
      placeId = input.profileDefaultPlaceId ?? FALLBACK_PLACE_ID;
    } else if (lookup === null) {
      // Definitively unknown
      warnings.push({
        parameter: URL_PARAM_PLACE,
        message: `Unknown place "${urlPlace}" in the URL. Using the default place.`,
      });
      placeId = input.profileDefaultPlaceId ?? FALLBACK_PLACE_ID;
    } else {
      placeId = lookup.id;
    }
  } else {
    placeId = input.profileDefaultPlaceId ?? FALLBACK_PLACE_ID;
  }

  // 4. People resolution.
  // The Chart tab carries a single person in "person"; the People tab carries
  // a list in "people". They are separate parameters so neither tab has to
  // guess what a multi-valued "people" means.
  const urlPerson = params.get(URL_PARAM_PERSON);
  const urlPeopleRaw = params.has(URL_PARAM_PEOPLE) ? params.get(URL_PARAM_PEOPLE) : null;
  const people: { id: string; name: string }[] = input.people ?? [];

  // Helper to validate person IDs against PB records
  const validPersonIds = new Set(people.map(p => p.id));

  let peopleChartPersonId: string | null = null;
  let peoplePersonIds: string[] = [];

  if (tab === 'calendar') {
    // The Calendar tab processes URL person IDs from the "people" parameter.
    if (urlPeopleRaw !== null) {
      // Explicit empty value clears the selection
      if (urlPeopleRaw === '') {
        peoplePersonIds = [];
      } else {
        const urlIds = urlPeopleRaw.split(URL_PEOPLE_SEPARATOR).map(s => s.trim()).filter(Boolean);
        const seen = new Set<string>();
        const valid: string[] = [];
        const unknown: string[] = [];

        for (const id of urlIds) {
          if (seen.has(id)) continue;
          seen.add(id);
          if (validPersonIds.has(id)) {
            valid.push(id);
          } else {
            unknown.push(id);
          }
        }

        if (unknown.length > 0) {
          for (const id of unknown) {
            warnings.push({
              parameter: URL_PARAM_PEOPLE,
              message: `${id} was not found in your people and was removed.`,
            });
          }
        }

        if (valid.length > 0) {
          // Sort by PocketBase order (people array is already in PB order)
          peoplePersonIds = valid.sort((a, b) => people.findIndex(p => p.id === a) - people.findIndex(p => p.id === b));
        } else if (input.people === null && urlPeopleRaw !== '') {
          // PB unavailable but URL has people - use URL IDs directly (can't validate)
          peoplePersonIds = urlIds;
        } else {
          peoplePersonIds = [];
        }
      }
    } else {
      peoplePersonIds = [];
    }
  } else if (tab === 'chart') {
    // Chart tab: the "person" parameter names exactly one person.
    if (urlPerson !== null) {
      if (urlPerson === '') {
        // Explicit empty - no chart person
        peopleChartPersonId = null;
      } else if (validPersonIds.has(urlPerson)) {
        peopleChartPersonId = urlPerson;
      } else if (input.people === null) {
        // PB unavailable - use the URL id directly (can't validate)
        peopleChartPersonId = urlPerson;
      } else {
        warnings.push({
          parameter: URL_PARAM_PERSON,
          message: `${urlPerson} was not found in your people. Using the saved selection.`,
        });
        peopleChartPersonId = people[0]?.id ?? null;
      }
    } else {
      peopleChartPersonId = people[0]?.id ?? null;
    }
  }
  // Settings tab: ignore people

  // 4b. People filter resolution. The ?people_filters param lists the enabled
  // calendar filters; when absent the defaults from transit-config apply.
  const urlFilters = params.get(URL_PARAM_PEOPLE_FILTERS);
  const peopleFilters = urlFilters !== null ? parsePeopleFilters(urlFilters) : defaultPeopleFilters();

  // 4c. House system resolution. Unknown values warn and fall back to EQUAL.
  const urlHouseSystem = params.get(URL_PARAM_HOUSE_SYSTEM);
  let houseSystem: HouseSystem;
  if (urlHouseSystem !== null) {
    if (isHouseSystem(urlHouseSystem)) {
      houseSystem = urlHouseSystem;
    } else {
      warnings.push({
        parameter: URL_PARAM_HOUSE_SYSTEM,
        message: `Unknown house system "${urlHouseSystem}" in the URL. Using ${DEFAULT_HOUSE_SYSTEM}.`,
      });
      houseSystem = DEFAULT_HOUSE_SYSTEM;
    }
  } else {
    houseSystem = DEFAULT_HOUSE_SYSTEM;
  }

  // 4d. Chart type resolution. Unknown values warn and fall back to biwheel.
  const urlChartType = params.get(URL_PARAM_CHART_TYPE);
  let chartType: ChartType;
  if (urlChartType !== null) {
    if (isChartType(urlChartType)) {
      chartType = urlChartType;
    } else {
      warnings.push({
        parameter: URL_PARAM_CHART_TYPE,
        message: `Unknown chart type "${urlChartType}" in the URL. Showing ${DEFAULT_CHART_TYPE}.`,
      });
      chartType = DEFAULT_CHART_TYPE;
    }
  } else {
    chartType = DEFAULT_CHART_TYPE;
  }

  // 5. Handle PB failure case
  if (input.people === null) {
    const urlPersonOrPeople = urlPerson ?? urlPeopleRaw;
    if (urlPersonOrPeople !== null) {
      // PB failed to load - URL people are used directly since we can't validate against PB
      warnings.push({
        parameter: tab === 'chart' ? URL_PARAM_PERSON : URL_PARAM_PEOPLE,
        message: 'Unable to load people from PocketBase. The people in the URL are being used directly.',
      });
    }
  }

  return {
    tab,
    instantUtc,
    dateExplicit,
    placeId,
    peopleChartPersonId,
    peoplePersonIds,
    peopleFilters,
    houseSystem,
    chartType,
    warnings,
  };
}

/**
 * Build the canonical URL from the resolved state.
 */
export function buildCanonicalUrl(
  currentUrl: URL,
  state: CanonicalUrlInput,
): URL {
  const url = new URL(currentUrl.toString());

  // Always set tab
  url.searchParams.set(URL_PARAM_TAB, state.tab);

  if (state.tab === 'settings') {
    // Remove date, place and people for settings
    url.searchParams.delete(URL_PARAM_DATE);
    url.searchParams.delete(URL_PARAM_PLACE);
    url.searchParams.delete(URL_PARAM_PERSON);
    url.searchParams.delete(URL_PARAM_PEOPLE);
    url.searchParams.delete(URL_PARAM_PEOPLE_FILTERS);
    url.searchParams.delete(URL_PARAM_HOUSE_SYSTEM);
    url.searchParams.delete(URL_PARAM_CHART_TYPE);
  } else {
    // Chart and People tabs. A default `now` is not persisted: writing it
    // would freeze the observation instant and make it stale on the next load.
    if (state.dateExplicit ?? true) {
      url.searchParams.set(URL_PARAM_DATE, formatInstantUtc(state.instantUtc));
    } else {
      url.searchParams.delete(URL_PARAM_DATE);
    }
    url.searchParams.set(URL_PARAM_PLACE, state.placeId);

    // Only persist a non-default house system so default URLs stay clean.
    const houseSystem = state.houseSystem ?? DEFAULT_HOUSE_SYSTEM;
    if (houseSystem !== DEFAULT_HOUSE_SYSTEM) {
      url.searchParams.set(URL_PARAM_HOUSE_SYSTEM, houseSystem);
    } else {
      url.searchParams.delete(URL_PARAM_HOUSE_SYSTEM);
    }

    if (state.tab === 'chart') {
      // The Chart tab carries one person in "person"; "people" belongs to the
      // People tab and is removed here so the two never overlap.
      url.searchParams.delete(URL_PARAM_PEOPLE);
      url.searchParams.delete(URL_PARAM_PEOPLE_FILTERS);
      if (state.chartPersonId) {
        url.searchParams.set(URL_PARAM_PERSON, state.chartPersonId);
      } else {
        url.searchParams.delete(URL_PARAM_PERSON);
      }
      // Only persist a non-default chart type so default URLs stay clean.
      const chartType = state.chartType ?? DEFAULT_CHART_TYPE;
      if (chartType !== DEFAULT_CHART_TYPE) {
        url.searchParams.set(URL_PARAM_CHART_TYPE, chartType);
      } else {
        url.searchParams.delete(URL_PARAM_CHART_TYPE);
      }
    } else if (state.tab === 'calendar') {
      url.searchParams.delete(URL_PARAM_CHART_TYPE);
      // The Calendar tab carries a list in "people"; "person" belongs to the
      // Chart tab and is removed here.
      url.searchParams.delete(URL_PARAM_PERSON);
      if (state.peoplePersonIds.length > 0) {
        url.searchParams.set(URL_PARAM_PEOPLE, state.peoplePersonIds.join(URL_PEOPLE_SEPARATOR));
      } else {
        // Explicit empty selection
        url.searchParams.set(URL_PARAM_PEOPLE, '');
      }
      // Enabled calendar filters, e.g. aspect:trine,motion:Direct
      const filters = state.peopleFilters ?? defaultPeopleFilters();
      url.searchParams.set(URL_PARAM_PEOPLE_FILTERS, serializePeopleFilters(filters));
    } else {
      url.searchParams.delete(URL_PARAM_CHART_TYPE);
    }
  }

  // Unknown parameters and hash are preserved automatically by URL/URLSearchParams

  return url;
}