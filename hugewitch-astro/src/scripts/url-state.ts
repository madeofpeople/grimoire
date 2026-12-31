// The URL is a projection of application state.
//
// This module is the only place in the app that writes history and the only
// caller that turns state into a canonical URL. Nothing else may call
// history.replaceState or read the app's query parameters.
//
// State flows one way: DOM event -> store mutation -> (persist, canonical URL
// write). A canonical write only happens from complete state, never from a
// best-effort read of a store that may not exist yet.

import { getSession, setSession, removeSession } from '../lib/session-state';
import { TAB_DOM_IDS, FALLBACK_PLACE_ID } from '../types/app-state';
import { SESSION_KEY_TAB, SESSION_KEY_INSTANT_UTC, SESSION_KEY_PLACE_ID, SESSION_KEY_CHART_PERSON_ID, SESSION_KEY_PEOPLE_PERSON_IDS } from '../types/app-state';
import { buildCanonicalUrl, resolveUrlState, defaultPeopleFilters, parsePeopleFilters, type CanonicalUrlInput, type PeopleFilterState, type ResolvedState } from '../lib/url-resolver';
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
  // Initialization barrier: no URL write until the resolved state is applied.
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

  return {
    tab,
    instantUtc: obs.instantUtc,
    placeId: obs.place?.id ?? FALLBACK_PLACE_ID,
    chartPersonId,
    peoplePersonIds,
    peopleFilters: currentPeopleFilters(),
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
      placeId: FALLBACK_PLACE_ID,
      peopleChartPersonId: null,
      peoplePersonIds: [],
      peopleFilters: defaultPeopleFilters(),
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
    peopleFilters: resolved.peopleFilters,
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
    // Set chart person from session - URL param will take precedence later
    // We set it here as a fallback for when there's no URL param
    const urlParams = new URLSearchParams(window.location.search);
    if (!urlParams.get('person')) {
      // Only set if no URL param present
      // This is handled differently now - URL param is source of truth
    }
  }

  // People selection
  const peoplePersonIdsRaw = getSession(SESSION_KEY_PEOPLE_PERSON_IDS);
  if (peoplePersonIdsRaw) {
    try {
      const ids = JSON.parse(peoplePersonIdsRaw);
      // URL params take precedence over session; we just keep session in sync
      // for cases where JavaScript is disabled
      const urlParams = new URLSearchParams(window.location.search);
      const urlPeople = urlParams.get('people');
      if (!urlPeople) {
        // No URL param, restore from session. The URL resolver reads the
        // session selection; no client-side store is involved.
      }
    } catch {
      // Ignore malformed session data
    }
  }
}

/**
 * Apply a tab by directly updating the DOM and dispatching tab-changed.
 * This doesn't rely on the ResultTabs click handler being attached yet.
 */
function applyTab(tabButtonId: string): void {
  if (typeof document === 'undefined') return;
  const tabKey = tabButtonId.replace(/-tab$/, '');

  if (typeof document.querySelectorAll === 'function') {
    document.querySelectorAll<HTMLElement>('[role="tabpanel"]').forEach((panel) => {
      panel.hidden = panel.id !== tabKey;
    });
    document.querySelectorAll<HTMLElement>('.result-tabs .result-tab').forEach((button) => {
      const isActive = button.getAttribute('data-tab') === tabKey;
      button.setAttribute('aria-selected', isActive ? 'true' : 'false');
      button.setAttribute('tabindex', isActive ? '0' : '-1');
    });
  }

  document.dispatchEvent(new CustomEvent('tab-changed', { detail: { tabId: tabKey } }));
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

  // People selection changes - now driven by URL params, not Alpine store effects
  // URL changes are handled by the browser/HTMX, not by Alpine reactivity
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
  // Chart will start via URL param observation
}