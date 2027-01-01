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

export function registerFilterStores() {
  Alpine.store('transitFilters', {
    transit: fromConfig(transitingPlanets),
    // The transits view starts showing everything; the user narrows it down.
    natal: Object.fromEntries(natalPoints.map((item) => [item.name, true])),
    aspect: Object.fromEntries([...majorAspects, ...minorAspects].map((item) => [item.name, true])),
    motion: { Direct: true, Retrograde: true },
    orbThreshold: 5,
  });
}
