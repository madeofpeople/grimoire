// Persists the filter checkbox states (both tabs) in session storage and
// restores them on load. Call after all filter stores are registered.
// Session storage is tab-scoped, so different tabs keep different filter state.

import Alpine from 'alpinejs';
import { getSession, setSession } from '../lib/session-state';
import { hasUrlPeopleDeepLink } from './url-state';

const STORAGE_KEY = 'selections';
const GROUPS: Record<string, string[]> = {
  transitFilters: ['transit', 'natal', 'aspect', 'motion'],
  peopleFilters: ['people', 'natal', 'aspect', 'motion'],
};

type Snapshot = Record<string, Record<string, Record<string, boolean>>>;

export function restoreSelections() {
  let saved: unknown;
  try {
    saved = JSON.parse(getSession(STORAGE_KEY) ?? 'null');
  } catch (error) {
    console.error('Unable to read saved selections:', error);
  }
  if (saved && typeof saved === 'object') {
    for (const [storeName, groups] of Object.entries(GROUPS)) {
      const store = Alpine.store(storeName) as Record<string, Record<string, boolean>>;
      for (const group of groups) {
        // Skip the people filter group when a URL people deep link is active;
        // URL selection replaces persisted selection.
        if (storeName === 'peopleFilters' && group === 'people' && hasUrlPeopleDeepLink()) {
          continue;
        }
        const savedGroup = (saved as Snapshot)[storeName]?.[group];
        if (!savedGroup) continue;
        for (const key of Object.keys(store[group])) {
          if (typeof savedGroup[key] === 'boolean') store[group][key] = savedGroup[key];
        }
      }
    }
  }

  // Writing every value keeps the effect subscribed to all checkboxes.
  Alpine.effect(() => {
    const snapshot: Snapshot = {};
    for (const [storeName, groups] of Object.entries(GROUPS)) {
      const store = Alpine.store(storeName) as Record<string, Record<string, boolean>>;
      snapshot[storeName] = {};
      for (const group of groups) {
        const groupObj = store[group];
        if (!groupObj) continue;
        const groupSnapshot: Record<string, boolean> = {};
        // Access each key to create fine-grained reactivity dependencies
        for (const key of Object.keys(groupObj)) {
          groupSnapshot[key] = groupObj[key];
        }
        snapshot[storeName][group] = groupSnapshot;
      }
    }
    try {
      setSession(STORAGE_KEY, JSON.stringify(snapshot));
    } catch (error) {
      console.error('Unable to save selections:', error);
    }
  });
}
