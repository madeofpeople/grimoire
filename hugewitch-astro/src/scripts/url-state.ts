import Alpine from 'alpinejs';
import { getDate, setDate, subscribeToDate } from './date-channels';

const TABS = ['chart-tab', 'people-tab', 'transits-tab', 'people-bulk-tab'];
const FILTER_STORES = ['transitFilters', 'peopleFilters'];
const FILTER_GROUPS: Record<string, string[]> = {
  transitFilters: ['transit', 'natal', 'aspect', 'motion'],
  peopleFilters: ['people', 'natal', 'aspect', 'motion'],
};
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

function applyFilters(storeName: string, raw: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return; }
  if (!parsed || typeof parsed !== 'object') return;
  const store = Alpine.store(storeName) as Record<string, Record<string, boolean>>;
  const saved = parsed as Record<string, Record<string, boolean>>;
  for (const group of FILTER_GROUPS[storeName]) {
    const savedGroup = saved[group];
    if (!savedGroup || typeof savedGroup !== 'object') continue;
    for (const key of Object.keys(store[group] ?? {})) {
      if (typeof savedGroup[key] === 'boolean') store[group][key] = savedGroup[key];
    }
  }
}

function buildSnapshot(storeName: string) {
  const store = Alpine.store(storeName) as Record<string, Record<string, boolean>>;
  const out: Record<string, Record<string, boolean>> = {};
  for (const group of FILTER_GROUPS[storeName]) out[group] = { ...store[group] };
  return out;
}

export function updateUrl() {
  const params = readParams();
  const tab = activeTabId();
  if (tab) params.set('tab', tab);
  for (const storeName of FILTER_STORES) {
    params.set(storeName, JSON.stringify(buildSnapshot(storeName)));
  }
  for (const ch of DATE_CHANNELS) {
    const d = getDate(ch);
    if (d) params.set(ch, d);
  }
  const query = params.toString();
  const url = query ? `${window.location.pathname}?${query}` : window.location.pathname;
  window.history.replaceState(null, '', url);
}

export function initUrlState() {
  const params = readParams();

  // URL takes precedence over localStorage on load.
  const tab = params.get('tab');
  if (tab && TABS.includes(tab)) applyTab(tab);

  for (const storeName of FILTER_STORES) {
    const raw = params.get(storeName);
    if (raw) applyFilters(storeName, raw);
  }

  for (const ch of DATE_CHANNELS) {
    const d = params.get(ch);
    if (d) setDate(ch, d);
  }

  // Keep URL in sync with filter checkbox state.
  Alpine.effect(() => {
    for (const storeName of FILTER_STORES) {
      const store = Alpine.store(storeName) as Record<string, Record<string, boolean>>;
      for (const group of FILTER_GROUPS[storeName]) void store[group];
    }
    updateUrl();
  });

  // Keep URL in sync with open calendar dates.
  for (const ch of DATE_CHANNELS) {
    subscribeToDate(ch, () => updateUrl());
  }

  // Keep URL in sync with tab changes.
  for (const id of TABS) {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', () => setTimeout(updateUrl, 0));
  }

  updateUrl();
}
