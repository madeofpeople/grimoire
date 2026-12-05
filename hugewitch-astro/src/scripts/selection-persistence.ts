// Persists the filter checkbox states (both tabs) in localStorage and
// restores them on load. Call after all filter stores are registered.

import Alpine from 'alpinejs';
import { storageKey } from '../lib/pb';

const STORAGE_KEY = storageKey('selections');
const GROUPS: Record<string, string[]> = {
  transitFilters: ['transit', 'natal', 'aspect', 'motion'],
  peopleFilters: ['people', 'natal', 'aspect', 'motion'],
};

type Snapshot = Record<string, Record<string, Record<string, boolean>>>;

export function restoreSelections() {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch (error) {
    console.error('Unable to read saved selections:', error);
  }
  if (saved && typeof saved === 'object') {
    for (const [storeName, groups] of Object.entries(GROUPS)) {
      const store = Alpine.store(storeName) as Record<string, Record<string, boolean>>;
      for (const group of groups) {
        const savedGroup = (saved as Snapshot)[storeName]?.[group];
        if (!savedGroup) continue;
        for (const key of Object.keys(store[group])) {
          if (typeof savedGroup[key] === 'boolean') store[group][key] = savedGroup[key];
        }
      }
    }
  }

  // Reading every value keeps the effect subscribed to all checkboxes.
  Alpine.effect(() => {
    const snapshot: Snapshot = {};
    for (const [storeName, groups] of Object.entries(GROUPS)) {
      const store = Alpine.store(storeName) as Record<string, Record<string, boolean>>;
      snapshot[storeName] = {};
      for (const group of groups) snapshot[storeName][group] = { ...store[group] };
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch (error) {
      console.error('Unable to save selections:', error);
    }
  });
}
