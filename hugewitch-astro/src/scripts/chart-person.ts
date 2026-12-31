// The Chart tab's selected person. The choice persists in the URL param
// ?person=pb_id and the chart is fetched from /api/chart?person=pb_id.
//
// The Alpine `chartPerson` store is a projection of the fetched person + chart
// used by the chart header (name, birth data, moon/ascendant longitudes). It
// is not a cache or source of truth: the URL is the source of truth for the
// selection, and the server owns the chart cache on the person record.

import Alpine from 'alpinejs';
import { getSession, setSession, removeSession } from '../lib/session-state';
import type { Person } from '../lib/people';
import { syncUrl } from './url-state';
import { SESSION_KEY_CHART_PERSON_ID } from '../types/app-state';

const STORAGE_KEY = SESSION_KEY_CHART_PERSON_ID;
const chartLoader = document.querySelector<HTMLElement>('[data-chart-loader]');

interface ChartPersonState {
  current: (Person & { id: string }) | null;
  moon_lon: number | null;
  asc_lon: number | null;
}

function chartPersonStore(): ChartPersonState {
  return Alpine.store('chartPerson') as ChartPersonState;
}

function setChartLoading(loading: boolean): void {
  if (!chartLoader) return;
  chartLoader.classList.toggle('is-loading', loading);
  chartLoader.setAttribute('aria-busy', loading ? 'true' : 'false');
}

/**
 * Get the chart person ID from URL param ?person=pb_id
 * Falls back to session storage.
 */
function getChartPersonIdFromUrl(): string | null {
  const urlParams = new URLSearchParams(window?.location?.search);
  const urlPersonId = urlParams.get('person');
  if (urlPersonId) return urlPersonId;

  return getSession(STORAGE_KEY) ?? null;
}

/**
 * Set the chart person ID in URL param and session.
 * URL param takes precedence; session is kept for fallback.
 */
export function setChartPersonId(personId: string | null): void {
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    if (personId) {
      url.searchParams.set('person', personId);
      window.history.replaceState(history.state, '', url.toString());
    } else {
      url.searchParams.delete('person');
      window.history.replaceState(history.state, '', url.toString());
    }
  }

  if (personId) {
    setSession(STORAGE_KEY, personId);
  } else {
    removeSession(STORAGE_KEY);
  }

  syncUrl();
}

/**
 * Initialize chart person from URL param on page load.
 */
export function initChartPersonFromUrl(): string | null {
  const personId = getChartPersonIdFromUrl();
  if (personId && typeof window !== 'undefined') {
    setSession(STORAGE_KEY, personId);
  }
  return personId;
}

/**
 * Get chart person selection from URL param.
 */
export function getChartPersonId(): string | null {
  return getChartPersonIdFromUrl();
}

let currentPersonId: string | null = null;
let onChartCallback: ((chartJson: string) => void) | null = null;
let onErrorCallback: ((message: string) => void) | null = null;

function clearChartPerson(): void {
  currentPersonId = null;
  const store = chartPersonStore();
  store.current = null;
  store.moon_lon = null;
  store.asc_lon = null;
}

async function loadChart(personId: string): Promise<void> {
  if (personId === currentPersonId) return;
  currentPersonId = personId;
  setChartLoading(true);
  try {
    const response = await fetch(`/api/chart?person=${encodeURIComponent(personId)}`, { credentials: 'include' });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result?.error || 'Unable to load the chart.');
    }

    const { person, chart } = result as {
      person: Person & { id: string };
      chart: { planets?: Record<string, { lon?: number }>; angles?: { ASC?: number } };
    };

    const store = chartPersonStore();
    store.current = person;
    store.moon_lon = chart?.planets?.Moon?.lon ?? null;
    store.asc_lon = chart?.angles?.ASC ?? null;

    onChartCallback?.(JSON.stringify(chart));
  } catch (error) {
    currentPersonId = null;
    onErrorCallback?.(error instanceof Error ? error.message : 'Unable to load the chart.');
  } finally {
    setChartLoading(false);
  }
}

/**
 * Register the chart person handler. Called before Alpine.start().
 * Fetches the chart for the resolved person and re-fetches when ?person=
 * changes (HTMX history push or browser back/forward).
 */
export function registerChartPerson(
  onChart: (chartJson: string) => void,
  onError: (message: string) => void,
  resolvedPersonId?: string | null,
) {
  Alpine.store('chartPerson', { current: null, moon_lon: null, asc_lon: null } satisfies ChartPersonState);
  onChartCallback = onChart;
  onErrorCallback = onError;

  const personId = resolvedPersonId ?? initChartPersonFromUrl();
  if (personId) {
    void loadChart(personId);
  }

  const onUrlChange = () => {
    const next = getChartPersonIdFromUrl();
    if (next) {
      void loadChart(next);
    } else {
      clearChartPerson();
    }
  };
  document.body.addEventListener('htmx:pushedIntoHistory', onUrlChange);
  window.addEventListener('popstate', onUrlChange);

  return personId;
}
