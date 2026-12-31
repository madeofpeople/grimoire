// The Chart tab's selected person. The choice persists in session storage and
// the person's natal chart is fetched (and cached) on selection.
// Session storage is tab-scoped, so different tabs keep different selections.

import Alpine from 'alpinejs';
import type { Person } from '../lib/people';
import { getSession, setSession } from '../lib/session-state';
import { peopleList, personKey, type PeopleListStore } from './people-store';
import { syncUrl } from './url-state';
import { SESSION_KEY_CHART_PERSON_ID } from '../types/app-state';

const STORAGE_KEY = SESSION_KEY_CHART_PERSON_ID;
const loader = document.querySelector<HTMLElement>('[data-chart-loader]');

function setChartLoading(loading: boolean): void {
  if (!loader) return;
  loader.classList.toggle('is-loading', loading);
  loader.setAttribute('aria-busy', loading ? 'true' : 'false');
}

export function registerChartPerson(
  onChart: (chartJson: string) => void,
  onError: (message: string) => void,
  resolvedPersonId?: string | null,
) {
  // The resolved person id comes from the URL resolver and is authoritative:
  // it is the only value that reflects the URL and the people list at the
  // same time. The session value is a fallback for when there is no resolved
  // id (no people loaded, or a signed-out visitor).
  const initialId = resolvedPersonId ?? getSession(STORAGE_KEY) ?? null;
  Alpine.store('chartPerson', {
    id: initialId,
    moon_lon: null,
    asc_lon: null,
    get current(): (Person & { id: string }) | null {
      if (!this.id) return null;
      const store = Alpine.store('peopleList') as PeopleListStore | undefined;
      const people = store ? store.people : [];
      return people.find((p: Person & { id: string }) => p.id === this.id) ?? null;
    },
  });
  const charts = new Map<string, string>();
  let request: AbortController | undefined;

  async function loadChart(person: Person & { id: string }) {
    const cached = charts.get(personKey(person));
    if (cached) {
      onChart(cached);
      // Extract moon_lon and asc_lon from cached chart data for the header
      try {
        const chart = JSON.parse(cached);
        const moonLon = chart.planets?.Moon?.lon ?? null;
        const ascLon = chart.angles?.ASC ?? null;
        const store = Alpine.store('chartPerson') as { id: string | null; moon_lon: number | null; asc_lon: number | null };
        store.moon_lon = moonLon;
        store.asc_lon = ascLon;
      } catch {}
      return;
    }
    setChartLoading(true);
    request?.abort();
    const current = new AbortController();
    request = current;
    try {
      const response = await fetch('/api/chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birth_date: person.birth_date, birth_time: person.birth_time, birth_city_id: person.birth_city_id }),
        signal: current.signal,
        credentials: 'include',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load the chart.');
      const chartJson = JSON.stringify(result.chart);
      charts.set(personKey(person), chartJson);
      
      // Extract moon_lon and asc_lon from chart data for the header
      const chart = result.chart;
      const moonLon = chart.planets?.Moon?.lon ?? null;
      const ascLon = chart.angles?.ASC ?? null;
      const store = Alpine.store('chartPerson') as { id: string | null; moon_lon: number | null; asc_lon: number | null };
      store.moon_lon = moonLon;
      store.asc_lon = ascLon;
      
      onChart(chartJson);
      setChartLoading(false);
    } catch (error) {
      if (current.signal.aborted) return; // a newer request owns the loader now
      setChartLoading(false);
      onError(`${person.name}: ${error instanceof Error ? error.message : 'Unable to load the chart.'}`);
    }
  }

  Alpine.effect(() => {
    const store = Alpine.store('chartPerson') as { id: string | null };
    const list = peopleList();
    if (list.length === 0) return;

    // Distinguish "no selection" from "selection not found".
    // - No selection: fall back to the first person.
    // - Selection not found: the named person is not in the loaded list (for
    //   example a user with more people than the page size). Picking the
    //   first person here would silently show the wrong chart and rewrite the
    //   URL to them.
    let person = list.find((item: Person & { id: string }) => item.id === store.id);
    if (!person) {
      if (store.id !== null) {
        // The requested person is not in the loaded list. Leave the selection
        // alone and report it instead of substituting somebody else.
        onError(`${store.id} was not found in your people.`);
        return;
      }
      person = list[0];
    }

    // Keep the store in sync when falling back to the first person. Note: a
    // write from inside the effect does NOT re-trigger it, so we proceed with
    // `person` directly rather than returning and waiting for a re-run.
    if (store.id !== person.id) store.id = person.id;
    try {
      setSession(STORAGE_KEY, person.id);
    } catch (error) {
      console.error('Unable to save the selected person:', error);
    }
    void loadChart(person);
    // Trigger URL sync when chart person changes
    syncUrl();
  });
  // Re-run chart person loading when peopleList changes, so the chart
  // picks up color changes or other person data updates from the People tab.
  // This effect runs after the initial registration and whenever the people
  // list is refreshed (e.g. after saving a person's color in the People tab).
  Alpine.effect(() => {
    const chartStore = Alpine.store('chartPerson') as { id: string | null };
    const peopleStore = Alpine.store('peopleList') as PeopleListStore | undefined;
    if (!peopleStore) return;
    const people = peopleStore.people;

    // If no chart person is selected or no people are loaded, do nothing.
    if (!chartStore.id || people.length === 0) return;

    // Find the current person in the store.
    const person = people.find((p: Person & { id: string }) => p.id === chartStore.id);
    if (!person) return;

    // Re-trigger chart loading so any updated fields (like color) are used.
    void loadChart(person);
  });

}