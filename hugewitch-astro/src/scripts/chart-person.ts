// The Chart tab's selected person. The choice persists in session storage and
// the person's natal chart is fetched (and cached) on selection.
// Session storage is tab-scoped, so different tabs keep different selections.

import Alpine from 'alpinejs';
import type { Person } from '../lib/people';
import { getSession, setSession } from '../lib/session-state';
import { peopleList, personKey } from './people-store';

const STORAGE_KEY = 'chartPerson';

export function registerChartPerson(
  onChart: (chartJson: string) => void,
  onError: (message: string) => void,
) {
  Alpine.store('chartPerson', { name: getSession(STORAGE_KEY) ?? '' });
  const charts = new Map<string, string>();
  let request: AbortController | undefined;

  async function loadChart(person: Person) {
    const cached = charts.get(personKey(person));
    if (cached) {
      onChart(cached);
      return;
    }
    request?.abort();
    const current = new AbortController();
    request = current;
    try {
      const response = await fetch('/api/chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birth_date: person.birth_date, birth_time: person.birth_time, birth_city_id: person.birth_city_id }),
        signal: current.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load the chart.');
      const chartJson = JSON.stringify(result.chart);
      charts.set(personKey(person), chartJson);
      onChart(chartJson);
    } catch (error) {
      if (current.signal.aborted) return;
      onError(`${person.name}: ${error instanceof Error ? error.message : 'Unable to load the chart.'}`);
    }
  }

  Alpine.effect(() => {
    const store = Alpine.store('chartPerson') as { name: string };
    const list = peopleList();
    if (list.length === 0) return;
    const person = list.find((item) => item.name === store.name) ?? list[0];
    // Keep the store in sync when falling back to the first person. Note: a
    // write from inside the effect does NOT re-trigger it, so we proceed with
    // `person` directly rather than returning and waiting for a re-run.
    if (store.name !== person.name) store.name = person.name;
    try {
      setSession(STORAGE_KEY, person.name);
    } catch (error) {
      console.error('Unable to save the selected person:', error);
    }
    void loadChart(person);
  });
}
