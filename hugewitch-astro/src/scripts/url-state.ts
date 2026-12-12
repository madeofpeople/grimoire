import Alpine from 'alpinejs';
import { getDate, setDate, subscribeToDate } from './date-channels';
import { getSession, setSession, removeSession } from '../lib/session-state';
import { CANONICAL_TABS, TAB_DOM_IDS, FALLBACK_PLACE_ID } from '../types/app-state';
import { URL_PARAM_TAB, URL_PARAM_DATE, URL_PARAM_PLACE, URL_PARAM_PEOPLE, URL_PEOPLE_SEPARATOR } from '../types/url';
import { SESSION_KEY_TAB, SESSION_KEY_INSTANT_UTC, SESSION_KEY_PLACE_ID, SESSION_KEY_CHART_PERSON_ID, SESSION_KEY_PEOPLE_PERSON_IDS } from '../types/app-state';
import { buildCanonicalUrl, type CanonicalUrlInput } from '../lib/url-resolver';
import { observationStore } from './observation-state';
import { notify } from './notifications';

const DATE_CHANNELS = ['biwheel', 'peopleView'];

// DOM ids for the tab buttons (derived from canonical tabs via TAB_DOM_IDS)
const TABS_DOM_IDS = Object.values(TAB_DOM_IDS);

// Debounce flag for coalescing syncUrl calls
let syncUrlScheduled = false;

// Initialization barrier: while true, no URL write happens. The first
// canonical write occurs only after PocketBase and Profile state settle and
// the resolved state has been applied in full.
let urlWriteSuppressed = true;

/**
 * The only function in the app that touches history for application state.
 * Builds the canonical URL from current live state and calls replaceState.
 */
export function syncUrl(): void {
  if (urlWriteSuppressed) return;
  if (syncUrlScheduled) return;
  syncUrlScheduled = true;

  // Use a microtask to coalesce multiple state changes in the same tick
  queueMicrotask(() => {
    syncUrlScheduled = false;
    try {
      const currentUrl = new URL(window.location.href);
      const state = currentCanonicalState();
      const canonicalUrl = buildCanonicalUrl(currentUrl, state);
      window.history.replaceState(history.state, '', canonicalUrl.toString());
    } catch (error) {
      console.error('Unable to update URL:', error);
    }
  });
}

/**
 * Reads the live canonical state from stores.
 */
function currentCanonicalState(): CanonicalUrlInput {
  const obs = observationStore();
  const chartPersonStore = Alpine.store('chartPerson') as { id: string | null } | undefined;
  const peopleFilters = Alpine.store('peopleFilters') as { people: Record<string, boolean> } | undefined;
  const activeTab = getActiveTab();

  // Get People selection in PocketBase order
  const peopleListStore = Alpine.store('peopleList') as { people: Array<{ id: string }> } | undefined;
  const peopleOrder = peopleListStore?.people.map(p => p.id) ?? [];
  const selectedPeople = peopleFilters
    ? Object.keys(peopleFilters.people ?? {}).filter(id => peopleFilters.people[id])
    : [];
  const peoplePersonIds = selectedPeople.sort((a, b) => peopleOrder.indexOf(a) - peopleOrder.indexOf(b));

  return {
    tab: activeTab,
    instantUtc: obs.instantUtc,
    placeId: obs.place?.id ?? FALLBACK_PLACE_ID,
    chartPersonId: chartPersonStore?.id ?? null,
    peoplePersonIds,
  };
}

/**
 * Gets the active canonical tab from the DOM.
 */
function getActiveTab(): 'chart' | 'people' | 'settings' {
  const tab = document.querySelector<HTMLButtonElement>('.result-tabs [role="tab"][aria-selected="true"]');
  const tabId = tab?.id ?? null;
  if (tabId === TAB_DOM_IDS.people) return 'people';
  if (tabId === TAB_DOM_IDS.settings) return 'settings';
  return 'chart';
}

/**
 * Apply a tab by clicking its button.
 */
function applyTab(id: string): void {
  const btn = document.getElementById(id) as HTMLButtonElement | null;
  if (btn) btn.click();
}

/**
 * Initialize URL state - the async initialization barrier.
 * Must be called after stores are registered but before consumers start.
 */
export async function initUrlState(): Promise<void> {
  // 1. Capture the initial URL without writing
  const capturedSearch = window.location.search;

  // 2. Load PocketBase people and profile default place in parallel
  const { loadPeopleSafely, loadProfileDefaultPlace } = await import('./people-store');
  const [peopleResult, profileDefaultPlaceId] = await Promise.all([
    loadPeopleSafely(),
    loadProfileDefaultPlace(),
  ]);

  // 3. Restore session place (now that IDs are available)
  restoreSessionPlace();

  // 4. Restore session person selections after people IDs are available
  restoreSessionSelections(peopleResult);

  // 5. Restore session filter groups
  restoreFilterGroups();

  // 6. Resolve every parameter using the resolver
  const { resolveUrlState } = await import('../lib/url-resolver');
  const { resolvePlaceForResolver } = await import('../lib/observation-place');
  const resolved = await resolveUrlState({
    search: capturedSearch,
    session: readSessionState(),
    profileDefaultPlaceId,
    people: peopleResult,
    resolvePlace: resolvePlaceForResolver,
    now: new Date().toISOString(),
  });

  // 7. Apply the resolved state
  await applyResolvedState(resolved);

  // 8. Surface any warnings
  for (const warning of resolved.warnings) {
    notify('warning', warning.message);
  }

  // 9. Set up triggers for future changes
  setupTriggers();

  // 10. Start consumers (Chart requests, People calendar)
  startConsumers();

  // 11-12. Persist resolved state to session, then write the URL once
  writeSessionState(resolved);

  // Release the barrier: from here on, state changes write the URL again.
  urlWriteSuppressed = false;
  syncUrl();
}

/**
 * Reads session state for the resolver.
 */
function readSessionState() {
  let peoplePersonIds: string[] | null = null;
  const rawPeopleIds = getSession(SESSION_KEY_PEOPLE_PERSON_IDS);
  if (rawPeopleIds) {
    try {
      const parsed = JSON.parse(rawPeopleIds);
      peoplePersonIds = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : null;
    } catch {
      peoplePersonIds = null;
    }
  }

  return {
    tab: getSession(SESSION_KEY_TAB),
    instantUtc: getSession(SESSION_KEY_INSTANT_UTC),
    placeId: getSession(SESSION_KEY_PLACE_ID),
    chartPersonId: getSession(SESSION_KEY_CHART_PERSON_ID),
    peoplePersonIds,
  };
}

/**
 * Restore session place.
 */
function restoreSessionPlace(): void {
  const sessionPlaceId = getSession(SESSION_KEY_PLACE_ID);
  if (sessionPlaceId) {
    // The place will be resolved by the resolver; we just ensure the observation store has it
    // Actually, the resolver handles place resolution. This is just for the observation store init.
  }
}

/**
 * Restore session person selections after PB people are available.
 */
function restoreSessionSelections(people: { id: string; name: string }[] | null): void {
  if (!people) return;

  const validPersonIds = new Set(people.map(p => p.id));

  // Chart person
  const chartPersonId = getSession(SESSION_KEY_CHART_PERSON_ID);
  if (chartPersonId && validPersonIds.has(chartPersonId)) {
    const chartPersonStore = Alpine.store('chartPerson') as { id: string | null } | undefined;
    if (chartPersonStore) chartPersonStore.id = chartPersonId;
  }

  // People selection
  const peoplePersonIdsRaw = getSession(SESSION_KEY_PEOPLE_PERSON_IDS);
  if (peoplePersonIdsRaw) {
    try {
      const ids = JSON.parse(peoplePersonIdsRaw);
      const filters = Alpine.store('peopleFilters') as { people: Record<string, boolean> } | undefined;
      if (filters) {
        for (const id of ids) {
          if (validPersonIds.has(id)) {
            filters.people[id] = true;
          }
        }
      }
    } catch {
      // Ignore malformed session data
    }
  }
}

/**
 * Restore session filter groups.
 */
function restoreFilterGroups(): void {
  // The selection-persistence.ts module handles this via its Alpine.effect
  // We just need to ensure it's called after initUrlState
  // (index.astro calls restoreSelections() after initUrlState)
}

/**
 * Apply the resolved state to stores.
 */
async function applyResolvedState(resolved: {
  tab: 'chart' | 'people' | 'settings';
  instantUtc: string;
  placeId: string;
  peopleChartPersonId: string | null;
  peoplePersonIds: string[];
}): Promise<void> {
  // Apply tab
  const tabDomId = resolved.tab === 'people' ? TAB_DOM_IDS.people
    : resolved.tab === 'settings' ? TAB_DOM_IDS.settings
    : TAB_DOM_IDS.chart;
  applyTab(tabDomId);

  // Apply observation
  const obsStore = observationStore();
  obsStore.setInstant(resolved.instantUtc);

  // The resolver returns the place ID; the store needs the full place
  // (coordinates + timezone) so the outer chart and calendar can use it.
  const { resolvePlaceForResolver } = await import('../lib/observation-place');
  const place = await resolvePlaceForResolver(resolved.placeId);
  if (place) {
    obsStore.setPlace(place);
  } else {
    notify('warning', `Could not resolve the observation place "${resolved.placeId}".`);
  }

  // Apply Chart person
  const chartPersonStore = Alpine.store('chartPerson') as { id: string | null } | undefined;
  if (chartPersonStore) {
    chartPersonStore.id = resolved.peopleChartPersonId;
  }

  // Apply People selection
  const filters = Alpine.store('peopleFilters') as { people: Record<string, boolean> } | undefined;
  if (filters) {
    // Clear all first
    for (const id of Object.keys(filters.people ?? {})) {
      filters.people[id] = false;
    }
    // Set resolved
    for (const id of resolved.peoplePersonIds) {
      filters.people[id] = true;
    }
  }
}

/**
 * Write resolved state to session storage.
 */
function writeSessionState(resolved: {
  tab: 'chart' | 'people' | 'settings';
  instantUtc: string;
  placeId: string;
  peopleChartPersonId: string | null;
  peoplePersonIds: string[];
}): void {
  setSession(SESSION_KEY_TAB, resolved.tab);
  setSession(SESSION_KEY_INSTANT_UTC, resolved.instantUtc);
  setSession(SESSION_KEY_PLACE_ID, resolved.placeId);
  if (resolved.peopleChartPersonId) {
    setSession(SESSION_KEY_CHART_PERSON_ID, resolved.peopleChartPersonId);
  } else {
    // Empty Chart selection: drop the stored id so it is not restored later
    removeSession(SESSION_KEY_CHART_PERSON_ID);
  }
  setSession(SESSION_KEY_PEOPLE_PERSON_IDS, JSON.stringify(resolved.peoplePersonIds));
}

/**
 * Set up triggers for future changes.
 */
function setupTriggers(): void {
  // Tab changes
  for (const id of TABS_DOM_IDS) {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', () => {
        // The tab-changed event will fire, and we'll syncUrl from there
        // We use a small delay to let the tab switch complete
        setTimeout(syncUrl, 0);
      });
    }
  }

  // Observation instant changes
  observationStore().subscribe(() => {
    syncUrl();
  });

  // Chart person changes
  Alpine.effect(() => {
    const store = Alpine.store('chartPerson') as { id: string | null } | undefined;
    if (store) void store.id;
    syncUrl();
  });

  // People selection changes
  Alpine.effect(() => {
    const filters = Alpine.store('peopleFilters') as { people: Record<string, boolean> } | undefined;
    if (filters) {
      // Track the entire people object to catch dynamically added keys
      void filters.people;
      // Persist people selection to session storage
      const selected = Object.keys(filters.people).filter(id => filters.people[id]);
      setSession(SESSION_KEY_PEOPLE_PERSON_IDS, JSON.stringify(selected));
    }
    syncUrl();
  });

  // Date changes (People view)
  subscribeToDate('peopleView', () => {
    syncUrl();
  });

  // Date changes (Biwheel)
  subscribeToDate('biwheel', () => {
    syncUrl();
  });
}

/**
 * Start Chart requests and People calendar setup.
 */
function startConsumers(): void {
  // Dispatch events to start the consumers
  const activeTab = getActiveTab();
  if (activeTab === 'people') {
    document.dispatchEvent(new CustomEvent('people:init'));
  }
  // Chart will start via its Alpine.effect when chartPerson changes
}

// Re-export for backward compatibility (these are removed in this chunk)
// The pending URL people mechanism is replaced by the resolver
export function setPendingUrlPeople(_names: string[]): void {
  // No-op - pending mechanism removed
}

export function takePendingUrlPeople(): { names: string[]; raw: string | null } | null {
  return null;
}

export function hasPendingUrlPeople(): boolean {
  return false;
}

export function hasUrlPeopleDeepLink(): boolean {
  return false;
}