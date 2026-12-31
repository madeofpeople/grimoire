// Alpine stores for the calendar checkbox filters. Groups are objects of
// name -> boolean so checkboxes can bind with x-model.
//
// The People tab's filters are URL-driven (?people_filters=group:name,...)
// and no longer use an Alpine store. Only the Transits tab still uses the
// `transitFilters` store.

import Alpine from 'alpinejs';
import { majorAspects, minorAspects, natalPoints, transitingPlanets } from '../lib/transit-config';

function fromConfig(items: { name: string; on: boolean }[]) {
  return Object.fromEntries(items.map((item) => [item.name, item.on]));
}

interface FilterStore {
  transit?: Record<string, boolean>;
  mundaneTransits?: boolean;
  natal: Record<string, boolean>;
  aspect: Record<string, boolean>;
  motion: Record<string, boolean>;
  orbThreshold: number;
  setAll(group: string, names: string[], on: boolean): void;
  [key: string]: unknown;
}

function makeStore(groups: { transit?: Record<string, boolean>; mundaneTransits?: boolean; natal: Record<string, boolean>; aspect: Record<string, boolean>; motion: Record<string, boolean>; orbThreshold: number }): FilterStore {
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
}
