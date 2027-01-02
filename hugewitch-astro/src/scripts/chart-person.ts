// The Chart tab's selected person. The choice persists in the URL param
// ?person=pb_id and the chart is fetched from /api/chart?person=pb_id.
//
// The Alpine `chartPerson` store is a projection of the fetched person + chart
// used by the chart header (name, birth data, moon/ascendant longitudes). It
// is not a cache or source of truth: the URL is the source of truth for the
// selection, and the server owns the chart cache on the person record.

import Alpine from 'alpinejs';
import type { Person } from '../lib/people';
import { parseHouseSystem, type HouseSystem } from '../lib/house-system';

const chartLoader = document.querySelector<HTMLElement>('[data-chart-loader]');

// A chart cached on the person record returns in a few milliseconds. Showing
// the overlay for that flashes it on every person switch, so it only appears
// when the request is slow enough to be a real Kerykeion calculation.
const LOADER_DELAY_MS = 150;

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
 */
function getChartPersonIdFromUrl(): string | null {
  const urlParams = new URLSearchParams(window?.location?.search);
  return urlParams.get('person');
}

/**
 * Get the house system from URL param ?house_system=, defaulting to EQUAL.
 */
function getHouseSystemFromUrl(): HouseSystem {
  const urlParams = new URLSearchParams(window?.location?.search);
  return parseHouseSystem(urlParams.get('house_system'));
}

let currentKey: string | null = null;
let onChartCallback: ((chartJson: string) => void) | null = null;
let onErrorCallback: ((message: string) => void) | null = null;

function clearChartPerson(): void {
  currentKey = null;
  const store = chartPersonStore();
  store.current = null;
  store.moon_lon = null;
  store.asc_lon = null;
}

async function loadChart(personId: string, houseSystem: HouseSystem): Promise<void> {
  const key = `${personId}|${houseSystem}`;
  if (key === currentKey) return;
  currentKey = key;

  const loaderTimer = setTimeout(() => setChartLoading(true), LOADER_DELAY_MS);

  try {
    const response = await fetch(
      `/api/chart?person=${encodeURIComponent(personId)}&house_system=${encodeURIComponent(houseSystem)}`,
      { credentials: 'include', cache: 'no-store' },
    );
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result?.error || 'Unable to load the chart.');
    }

    const { person, chart } = result as {
      person: Person & { id: string };
      chart: { subject?: { points?: Record<string, { abs_pos?: number }> } };
    };

    const store = chartPersonStore();
    store.current = person;
    store.moon_lon = chart?.subject?.points?.Moon?.abs_pos ?? null;
    store.asc_lon = chart?.subject?.points?.Ascendant?.abs_pos ?? null;

    onChartCallback?.(JSON.stringify(chart));
  } catch (error) {
    currentKey = null;
    onErrorCallback?.(error instanceof Error ? error.message : 'Unable to load the chart.');
  } finally {
    clearTimeout(loaderTimer);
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

  const personId = resolvedPersonId ?? getChartPersonIdFromUrl();
  if (personId) {
    void loadChart(personId, getHouseSystemFromUrl());
  }

  const onUrlChange = () => {
    const next = getChartPersonIdFromUrl();
    if (next) {
      void loadChart(next, getHouseSystemFromUrl());
    } else {
      clearChartPerson();
    }
  };
  document.body.addEventListener('htmx:pushedIntoHistory', onUrlChange);
  window.addEventListener('popstate', onUrlChange);
  document.body.addEventListener('house-system-changed', onUrlChange);

  return personId;
}
