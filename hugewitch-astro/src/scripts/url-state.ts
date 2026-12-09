import Alpine from 'alpinejs';
import { getDate, setDate, subscribeToDate } from './date-channels';
import { getSession, setSession } from '../lib/session-state';

const TABS = ['chart-tab', 'people-tab', 'transits-tab', 'people-bulk-tab'];
const DATE_CHANNELS = ['biwheel', 'explorerNatal', 'peopleView'];

function readParams() {
  return new URLSearchParams(window.location.search);
}

function activeTabId(): string | null {
  const tab = document.querySelector<HTMLButtonElement>('.result-tabs [role="tab"][aria-selected="true"]');
  return tab?.id ?? null;
}

function applyTab(id: string) {
  const btn = document.getElementById(id) as HTMLButtonElement | null;
  if (!btn) return;
  btn.click();
}

// People whose peopleFilters.people flag is true.
function selectedPeople(): string[] {
  const filters = Alpine.store('peopleFilters') as { people: Record<string, boolean> };
  return Object.entries(filters.people ?? {})
    .filter(([, on]) => on)
    .map(([name]) => name);
}

function applySelectedPeople(names: string[]) {
  const filters = Alpine.store('peopleFilters') as { people: Record<string, boolean> };
  for (const name of Object.keys(filters.people)) filters.people[name] = false;
  for (const name of names) {
    if (filters.people[name] !== undefined) filters.people[name] = true;
  }
}

// Only shareable state lives in the URL: tab, and (on the people tab) the
// calendar date and selected people. Everything else lives in session storage.
export function updateUrl() {
  const params = readParams();
  const tab = activeTabId();
  if (tab) params.set('tab', tab);

  if (tab === 'people-tab') {
    const date = getDate('peopleView');
    if (date) params.set('date', date);
    const people = selectedPeople();
    if (people.length) params.set('people', people.join(','));
  } else {
    params.delete('date');
    params.delete('people');
  }

  const query = params.toString();
  const url = query ? `${window.location.pathname}?${query}` : window.location.pathname;
  window.history.replaceState(null, '', url);
}

export function initUrlState() {
  const params = readParams();

  // URL takes precedence for tab on load.
  const tab = params.get('tab');
  if (tab && TABS.includes(tab)) applyTab(tab);

  // Restore calendar dates from session storage (not URL).
  for (const ch of DATE_CHANNELS) {
    const d = getSession(`date.${ch}`);
    if (d) setDate(ch, d);
  }

  // For the people tab, date and selected people come from the URL (deep links).
  if (tab === 'people-tab') {
    const date = params.get('date');
    if (date) setDate('peopleView', date);

    const people = params.get('people');
    if (people) applySelectedPeople(people.split(','));
  }

  // Persist dates to session storage (not URL) on every change.
  for (const ch of DATE_CHANNELS) {
    subscribeToDate(ch, () => {
      const d = getDate(ch);
      if (d) setSession(`date.${ch}`, d);
    });
  }

  // Keep tab synced to the URL.
  for (const id of TABS) {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', () => setTimeout(updateUrl, 0));
  }

  // Keep people selection synced to the URL.
  Alpine.effect(() => {
    const tab = activeTabId();
    if (tab !== 'people-tab') return;
    // Access peopleList to re-run when people are added/removed.
    const list = Alpine.store('peopleList') as { people: Array<{ name: string }> } | undefined;
    if (list?.people) {
      for (const person of list.people) void person.name;
    }
    // Access peopleFilters.people to track reactivity for current people.
    const filters = Alpine.store('peopleFilters') as { people: Record<string, boolean> };
    for (const name of Object.keys(filters.people ?? {})) {
      void filters.people[name];
    }
    updateUrl();
  });

  updateUrl();
}
