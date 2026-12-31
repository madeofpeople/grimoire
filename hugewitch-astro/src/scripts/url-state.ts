// The URL is a projection of application state.
//
// This module is the only place in the app that writes history and the only
// caller that turns state into a canonical URL. Nothing else may call
// history.replaceState or read the app's query parameters.
//
// State flows one way: DOM event -> store mutation -> (persist, canonical URL
// write). A canonical write only happens from complete state, never from a
// best-effort read of a store that may not exist yet.

import Alpine from 'alpinejs';
import { getSession, setSession, removeSession } from '../lib/session-state';
import { TAB_DOM_IDS, FALLBACK_PLACE_ID } from '../types/app-state';
import { SESSION_KEY_TAB, SESSION_KEY_INSTANT_UTC, SESSION_KEY_PLACE_ID, SESSION_KEY_CHART_PERSON_ID, SESSION_KEY_PEOPLE_PERSON_IDS } from '../types/app-state';
import { buildCanonicalUrl, resolveUrlState, type CanonicalUrlInput, type ResolvedState } from '../lib/url-resolver';
import { observationStore } from './observation-state';
import { activeTab, registerTabState, subscribeToTab } from './tab-state';
import { notify } from './notifications';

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
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') return;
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
  const tab = activeTab();

  // Get People selection in PocketBase order
  const peopleListStore = Alpine.store('peopleList') as { people: Array<{ id: string }> } | undefined;
  const peopleOrder = peopleListStore?.people.map(p => p.id) ?? [];
  const selectedPeople = peopleFilters
    ? Object.keys(peopleFilters.people ?? {}).filter(id => peopleFilters.people[id])
    : [];
  const peoplePersonIds = selectedPeople.sort((a, b) => peopleOrder.indexOf(a) - peopleOrder.indexOf(b));

  return {
    tab,
    instantUtc: obs.instantUtc,
    placeId: obs.place?.id ?? FALLBACK_PLACE_ID,
    chartPersonId: chartPersonStore?.id ?? null,
    peoplePersonIds,
  };
}

/**
 * Apply a tab by directly updating the DOM and dispatching tab-changed.
 * This doesn't rely on the ResultTabs click handler being attached yet,
 * so it works regardless of hydration order.
 */
function applyTab(id: string): void {
  const canonicalTab = id.replace(/-tab$/, '');
  const tabsElement = document.querySelector('.result-tabs');
  if (!tabsElement) return;

  const buttons = tabsElement.querySelectorAll('.result-tab');
  buttons.forEach(btn => {
    const btnTab = btn.getAttribute('data-tab');
    const isActive = btnTab === canonicalTab;
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    btn.setAttribute('tabindex', isActive ? '0' : '-1');
  });

  const panelIds = Array.from(buttons)
    .map(b => b.getAttribute('data-tab'))
    .filter((id): id is string => Boolean(id));
  panelIds.forEach(panelId => {
    const el = document.getElementById(panelId);
    if (el) el.hidden = panelId !== canonicalTab;
  });

  document.dispatchEvent(new CustomEvent('tab-changed', { detail: { tabId: canonicalTab } }));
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
      placeId: FALLBACK_PLACE_ID,
      chartPersonId: null,
      peoplePersonIds: [],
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

  // 3. Restore session person selections after people IDs are available
  restoreSessionSelections(peopleResult);

  // 4. Resolve every parameter using the resolver
  const { resolvePlaceForResolver } = await import('../lib/observation-place');
  const resolved = await resolveUrlState({
    search: capturedSearch,
    session: readSessionState(),
    profileDefaultPlaceId,
    people: peopleResult.status === 'ok' ? peopleResult.people : null,
    resolvePlace: resolvePlaceForResolver,
    // Second precision: the canonical URL format is 'YYYY-MM-DDTHH:mm:ssZ',
    // and new Date().toISOString() would add milliseconds.
    now: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });

  // 5. Apply the resolved state
  await applyResolvedState(resolved);

  // 6. Surface any warnings
  for (const warning of resolved.warnings) {
    notify('warning', warning.message);
  }

  // 7. Set up triggers for future changes
  setupTriggers();

  // 8. Start consumers (Chart requests, People calendar)
  startConsumers();

  // 9. Persist resolved state to session, then write the URL once
  writeSessionState(resolved);

  // Release the barrier: from here on, state changes write the URL again.
  urlWriteSuppressed = false;

  // 10. The first canonical write uses the resolved state, not a re-read of
  // the stores. The stores may not exist yet (the chart person store is
  // registered later), and reading them here would drop the person from the
  // URL on the first write.
  writeCanonicalUrl({
    tab: resolved.tab,
    instantUtc: resolved.instantUtc,
    placeId: resolved.placeId,
    chartPersonId: resolved.peopleChartPersonId,
    peoplePersonIds: resolved.peoplePersonIds,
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
    const currentUrl = new URL(window.location.href);
    const canonicalUrl = buildCanonicalUrl(currentUrl, state);
    window.history.replaceState(history.state, '', canonicalUrl.toString());
  } catch (error) {
    console.error('Unable to update URL:', error);
  }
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
 * Restore session person selections after PB people are available.
 */
function restoreSessionSelections(result: { status: string; people?: { id: string; name: string }[] }): void {
  if (result.status !== 'ok' || !result.people) return;

  const validPersonIds = new Set(result.people.map(p => p.id));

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
 * Apply the resolved state to stores.
 */
async function applyResolvedState(resolved: ResolvedState): Promise<void> {
  // Apply tab
  applyTab(TAB_DOM_IDS[resolved.tab]);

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
function writeSessionState(resolved: ResolvedState): void {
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
  // Tab changes. The tab bar dispatches "tab-changed"; tab-state.ts owns the
  // canonical value and notifies us.
  subscribeToTab(() => {
    // window is not available on the server (SSR)
    if (typeof window !== 'undefined') syncUrl();
  });

  // Date changes. The shared observation store owns the instant; every date
  // control writes to it, and its subscription drives the canonical URL.
  observationStore().subscribe(() => {
    // window is not available on the server (SSR)
    if (typeof window !== 'undefined') syncUrl();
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
    // window is not available on the server (SSR)
    if (typeof window !== 'undefined') syncUrl();
  });
}

/**
 * Start Chart requests and People calendar setup.
 */
function startConsumers(): void {
  // Dispatch events to start the consumers
  const tab = activeTab();
  if (tab === 'people') {
    document.dispatchEvent(new CustomEvent('people:init', { detail: { tabId: tab } }));
  }
  if (tab === 'transits') {
    document.dispatchEvent(new CustomEvent('transits:init', { detail: { tabId: tab } }));
  }
  // Chart will start via its Alpine.effect when chartPerson changes
}