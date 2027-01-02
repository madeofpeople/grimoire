import { FALLBACK_PLACE_ID, AppLifecycle, DEFAULT_CHART_TYPE, isChartType, type ChartType } from '../types/app-state';
import { URL_PARAM_CHART_TYPE } from '../types/url';
import { buildCanonicalUrl, resolveUrlState, defaultPeopleFilters, parsePeopleFilters, type CanonicalUrlInput, type PeopleFilterState, type ResolvedState } from '../lib/url-resolver';
import { DEFAULT_HOUSE_SYSTEM, parseHouseSystem } from '../lib/house-system';
import { withParams } from '../lib/url-params';
import { observationStore } from './observation-state';
import { activeTab, registerTabState, subscribeToTab } from './tab-state';
import { setActiveTab } from './tabs';
import { notify } from './notifications';

// Debounce flag for coalescing syncUrl calls
let syncUrlScheduled = false;

// The application lifecycle.
let lifecycle = AppLifecycle.BOOTSTRAPPING;

// Whether the observation instant was explicitly set (URL or user action).
// A default `now` is not written to the canonical URL, so it cannot go stale.
let dateExplicit = false;
let lastInstant = '';

/**
 * The only function in the app that touches history for application state.
 * Builds the canonical URL from current live state and calls replaceState.
 */
export function syncUrl(): void {
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') return;
  // Initialization barrier: no URL write until the resolved state is applied.
  if (lifecycle !== AppLifecycle.READY) return;
  if (syncUrlScheduled) return;
  syncUrlScheduled = true;

  // Use a microtask to coalesce multiple state changes in the same tick
  queueMicrotask(() => {
    syncUrlScheduled = false;
    try {
      writeHistory(buildCanonicalUrl(new URL(window.location.href), currentCanonicalState()));
    } catch (error) {
      console.error('Unable to update URL:', error);
    }
  });
}

/**
 * Write a view-local query parameter (the transits window, orb, filters and
 * open accordions). These are view state rather than canonical app state, so
 * they are written directly instead of through buildCanonicalUrl. The write
 * still lives here so the single-writer invariant holds.
 */
export function setViewParam(name: string, value: string | null): void {
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') return;
  writeHistory(withParams(new URL(window.location.href), { [name]: value }));
}

/**
 * Write the Chart-tab sub-view (natal | transit | biwheel). The default
 * (biwheel) is omitted so default URLs stay clean.
 */
export function setChartType(type: ChartType): void {
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') return;
  writeHistory(withParams(new URL(window.location.href), {
    [URL_PARAM_CHART_TYPE]: type === DEFAULT_CHART_TYPE ? null : type,
  }));
}

/** The single history.replaceState call. The URL is the state, nothing else writes it. */
function writeHistory(url: URL): void {
  window.history.replaceState(history.state, '', url.toString());
}

/**
 * Reads the People-tab filter state from the URL (?people_filters).
 * Falls back to the transit-config defaults when the param is absent.
 */
function currentPeopleFilters(): PeopleFilterState {
  const urlParams = new URLSearchParams(window.location.search);
  const raw = urlParams.get('people_filters');
  return raw !== null ? parsePeopleFilters(raw) : defaultPeopleFilters();
}

/**
 * Reads the live canonical state from URL params and session storage.
 * No Alpine stores are needed - URL is the source of truth.
 */
function currentCanonicalState(): CanonicalUrlInput {
  const obs = observationStore();
  const urlParams = new URLSearchParams(window.location.search);
  
  // Get chart person ID from URL param ?person=pb_id
  const chartPersonId = urlParams.get('person') ?? null;

  // Get people selection from URL params ?people=pb_id1,pb_id2
  const peopleParam = urlParams.get('people');
  let peoplePersonIds: string[] = [];
  if (peopleParam) {
    peoplePersonIds = peopleParam.split(',').filter((id): id is string => Boolean(id));
  }

  const tab = activeTab();
  const houseSystem = parseHouseSystem(urlParams.get('house_system'));
  const rawChartType = urlParams.get(URL_PARAM_CHART_TYPE);
  const chartType: ChartType = isChartType(rawChartType) ? rawChartType : DEFAULT_CHART_TYPE;

  return {
    tab,
    instantUtc: obs.instantUtc,
    dateExplicit,
    placeId: obs.place?.id ?? FALLBACK_PLACE_ID,
    chartPersonId,
    peoplePersonIds,
    peopleFilters: currentPeopleFilters(),
    houseSystem,
    chartType,
  };
}

/**
 * Initialize URL state - the async initialization barrier.
 * Must be called after stores are registered but before consumers start.
 *
 * Returns the resolved state so the caller can apply it without re-reading
 * stores that may not exist yet.
 */
export async function initUrlState(): Promise<ResolvedState> {
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') {
    // Return a minimal resolved state for SSR
    return {
      tab: 'chart',
      instantUtc: '',
      dateExplicit: false,
      placeId: FALLBACK_PLACE_ID,
      peopleChartPersonId: null,
      peoplePersonIds: [],
      peopleFilters: defaultPeopleFilters(),
      houseSystem: DEFAULT_HOUSE_SYSTEM,
      chartType: DEFAULT_CHART_TYPE,
      warnings: [],
    };
  }

  // 1. Capture the initial URL without writing
  const capturedSearch = window.location.search;

  // 2. Listen for tab changes before the first tab is applied, so the
  // canonical tab reflects the tab the URL resolved to.
  registerTabState();

  // 2. Load PocketBase people and profile default place in parallel
  const { loadPeopleSafely, loadProfileDefaultPlace } = await import('./people-store');
  const [peopleResult, profileDefaultPlaceId] = await Promise.all([
    loadPeopleSafely(),
    loadProfileDefaultPlace(),
  ]);

  // 3. Resolve every parameter using the resolver
  const { resolvePlaceForResolver } = await import('../lib/observation-place');
  const resolved = await resolveUrlState({
    search: capturedSearch,
    profileDefaultPlaceId,
    people: peopleResult.status === 'ok' ? peopleResult.people : null,
    resolvePlace: resolvePlaceForResolver,
    // Second precision: the canonical URL format is 'YYYY-MM-DDTHH:mm:ssZ',
    // and new Date().toISOString() would add milliseconds.
    now: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });

  // 5. Apply the resolved state
  await applyResolvedState(resolved);
  dateExplicit = resolved.dateExplicit;
  lastInstant = resolved.instantUtc;

  // 6. Surface any warnings
  for (const warning of resolved.warnings) {
    notify('warning', warning.message);
  }

  // 7. Set up triggers for future changes
  setupTriggers();

  // 8. Start consumers (Chart requests, People calendar)
  startConsumers();

  // 9. Release the barrier: from here on, state changes write the URL again.
  lifecycle = AppLifecycle.READY;

  // 10. The first canonical write uses the resolved state, not a re-read
  // of the stores. The stores may not exist yet (the chart person store is
  // registered later), and reading them here would drop the person from the
  // URL on the first write.
  writeCanonicalUrl({
    tab: resolved.tab,
    instantUtc: resolved.instantUtc,
    dateExplicit: resolved.dateExplicit,
    placeId: resolved.placeId,
    chartPersonId: resolved.peopleChartPersonId,
    peoplePersonIds: resolved.peoplePersonIds,
    peopleFilters: resolved.peopleFilters,
    houseSystem: resolved.houseSystem,
    chartType: resolved.chartType,
  });

  return resolved;
}

/**
 * Write a canonical URL from an explicit, complete state.
 */
function writeCanonicalUrl(state: CanonicalUrlInput): void {
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') return;
  try {
    writeHistory(buildCanonicalUrl(new URL(window.location.href), state));
  } catch (error) {
    console.error('Unable to update URL:', error);
  }
}

/**
 * Apply the resolved state to stores.
 */
async function applyResolvedState(resolved: ResolvedState): Promise<void> {
  // Apply tab
  setActiveTab(resolved.tab);

  // Apply observation
  const obsStore = observationStore();
  obsStore.setInstant(resolved.instantUtc);

  // Apply the resolved place so the observation store carries the full place
  // (label, coordinates, timezone), not just the id.
  const { resolvePlaceForResolver } = await import('../lib/observation-place');
  const place = await resolvePlaceForResolver(resolved.placeId);
  if (place) {
    obsStore.setPlace(place);
  }

  // Apply chart person from URL param
  // The chart person is fetched by chart-person.ts from ?person=; the Alpine
  // chartPerson store is a header projection populated after the fetch.

  // People selection and calendar filters are URL-driven; nothing to apply
  // to a client-side store.
}

/**
 * Set up triggers for future changes.
 */
function setupTriggers(): void {
  // Tab changes. The tab bar dispatches "tab-changed"; tab-state.ts owns the
  // canonical value and notifies us.
  subscribeToTab(() => {
    // window is not available on the server (SSR)
    if (typeof window !== 'undefined') syncUrl();
  });

  // Date changes. The shared observation store owns the instant; every date
  // control writes to it, and its subscription drives the canonical URL.
  observationStore().subscribe((obs) => {
    // window is not available on the server (SSR)
    if (typeof window === 'undefined') return;
    // The subscription fires immediately with the resolved value; only a
    // change after READY is a user action that should persist the date.
    if (lifecycle === AppLifecycle.READY && obs.instantUtc !== lastInstant) {
      dateExplicit = true;
    }
    lastInstant = obs.instantUtc;
    syncUrl();
  });

  // People selection changes - now driven by URL params, not Alpine store effects
  // URL changes are handled by the browser/HTMX, not by Alpine reactivity
}

/**
 * Start Chart requests and Calendar setup.
 */
function startConsumers(): void {
  // Dispatch events to start the consumers
  const tab = activeTab();
  if (tab === 'calendar') {
    document.dispatchEvent(new CustomEvent('people:init', { detail: { tabId: tab } }));
  }
  // Chart will start via URL param observation
}
