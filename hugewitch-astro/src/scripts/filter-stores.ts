// Alpine stores for the calendar checkbox filters. Groups are objects of
// name -> boolean so checkboxes can bind with x-model.

import Alpine from 'alpinejs';
import { majorAspects, minorAspects, natalPoints, transitingPlanets } from '../lib/transit-config';

function fromConfig(items: { name: string; on: boolean }[]) {
  return Object.fromEntries(items.map((item) => [item.name, item.on]));
}

interface FilterStore {
  [group: string]: Record<string, boolean> | ((group: string, names: string[], on: boolean) => void);
  setAll(group: string, names: string[], on: boolean): void;
}

function makeStore(groups: Record<string, Record<string, boolean>>): FilterStore {
  return {
    ...groups,
    setAll(group: string, names: string[], on: boolean) {
      const target = this[group] as Record<string, boolean>;
      for (const name of names) target[name] = on;
    },
  };
}

export function registerFilterStores() {
  Alpine.store('transitFilters', makeStore({
    transit: fromConfig(transitingPlanets),
    natal: fromConfig(natalPoints),
    aspect: fromConfig([...majorAspects, ...minorAspects]),
    motion: { Direct: true, Retrograde: true },
  }));
  // The `people` entries are seeded by registerPeopleStore from storage.
  Alpine.store('peopleFilters', makeStore({
    people: {},
    natal: fromConfig(natalPoints),
    aspect: fromConfig([...majorAspects, ...minorAspects]),
    motion: { Direct: true, Retrograde: true },
  }));
}
