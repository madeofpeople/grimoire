// Alpine stores for the calendar checkbox filters. Groups are objects of
// name -> boolean so checkboxes can bind with x-model.

import Alpine from 'alpinejs';
import { majorAspects, minorAspects, natalPoints, transitingPlanets } from '../lib/transit-config';
import { syncUrl } from './url-state';

function fromConfig(items: { name: string; on: boolean }[]) {
  return Object.fromEntries(items.map((item) => [item.name, item.on]));
}

interface FilterStore {
  people?: Record<string, boolean>;
  transit?: Record<string, boolean>;
  mundaneTransits?: boolean;
  natal: Record<string, boolean>;
  aspect: Record<string, boolean>;
  motion: Record<string, boolean>;
  orbThreshold: number;
  setAll(group: string, names: string[], on: boolean): void;
  [key: string]: unknown;
}

function makeStore(groups: { people?: Record<string, boolean>; transit?: Record<string, boolean>; mundaneTransits?: boolean; natal: Record<string, boolean>; aspect: Record<string, boolean>; motion: Record<string, boolean>; orbThreshold: number }): FilterStore {
  return {
    ...groups,
    setAll(group: string, names: string[], on: boolean) {
      const target = this[group] as Record<string, boolean>;
      for (const name of names) target[name] = on;
    },
    setAllMundane(on: boolean) {
      this.mundaneTransits = on;
    },
  };
}

export function registerFilterStores() {
  Alpine.store('transitFilters', makeStore({
    transit: fromConfig(transitingPlanets),
    natal: fromConfig(natalPoints),
    aspect: fromConfig([...majorAspects, ...minorAspects]),
    motion: { Direct: true, Retrograde: true },
    orbThreshold: 5,
  }));
  // The `people` entries are seeded by registerPeopleStore from storage.
  Alpine.store('peopleFilters', makeStore({
    people: {},
    mundaneTransits: true,
    natal: fromConfig(natalPoints),
    aspect: fromConfig([...majorAspects, ...minorAspects]),
    motion: { Direct: true, Retrograde: true },
    orbThreshold: 5,
  }));

  // Trigger syncUrl when people selection changes
  Alpine.effect(() => {
    const peopleFilters = Alpine.store('peopleFilters') as { people: Record<string, boolean> } | undefined;
    if (peopleFilters) {
      // Track the entire people object to catch dynamically added keys
      void peopleFilters.people;
    }
    syncUrl();
  });
}