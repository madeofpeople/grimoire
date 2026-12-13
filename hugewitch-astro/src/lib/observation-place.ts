import type { City } from './cities';
import type { ObservationPlace } from '../types/app-state';
export type { ObservationPlace };

/**
 * Result of resolving a GeoNames city ID to an ObservationPlace.
 */
export type PlaceLookup =
  | { ok: true; place: ObservationPlace }
  | { ok: false; reason: 'unknown' | 'unavailable' };

function toObservationPlace(city: City): ObservationPlace {
  return {
    id: city.id,
    label: [city.name, city.region, city.country].filter(Boolean).join(', '),
    latitude: city.latitude,
    longitude: city.longitude,
    timezone: city.timezone,
  };
}

/**
 * Resolve a GeoNames city ID from the server-side dataset.
 * The dataset lives on the server's filesystem, so this path is only usable
 * where Node APIs are available (SSR, API routes).
 */
async function resolvePlaceOnServer(cityId: string): Promise<PlaceLookup> {
  try {
    const { getCities } = await import('./cities');
    const cities = await getCities();
    const city = cities.find((c) => c.id === cityId);

    if (!city) {
      return { ok: false, reason: 'unknown' };
    }

    return { ok: true, place: toObservationPlace(city) };
  } catch (error) {
    console.error('Failed to resolve place:', error);
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * Resolve a GeoNames city ID through the cities API.
 * The browser cannot read the GeoNames dataset directly, so it asks the server
 * for the single record it needs.
 */
async function resolvePlaceOverHttp(cityId: string): Promise<PlaceLookup> {
  try {
    const response = await fetch(`/api/cities?id=${encodeURIComponent(cityId)}`, { credentials: 'include' });
    if (!response.ok) {
      return { ok: false, reason: 'unavailable' };
    }
    const city = (await response.json()) as City | null;
    if (!city) {
      return { ok: false, reason: 'unknown' };
    }
    return { ok: true, place: toObservationPlace(city) };
  } catch (error) {
    console.error('Failed to resolve place:', error);
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * Resolve a GeoNames city ID to an ObservationPlace.
 * - 'unknown': the city ID was not found in the dataset (definitive miss)
 * - 'unavailable': network/service failure (transient, caller should preserve raw URL place and warn)
 */
export async function resolvePlace(cityId: string): Promise<PlaceLookup> {
  if (!cityId || typeof cityId !== 'string') {
    return { ok: false, reason: 'unknown' };
  }

  // import.meta.env.SSR lets the bundler drop the Node-only dataset module
  // from the browser build; the window check covers test environments.
  if (import.meta.env.SSR || typeof window === 'undefined') {
    return resolvePlaceOnServer(cityId);
  }
  return resolvePlaceOverHttp(cityId);
}

/**
 * Resolve a GeoNames city ID to an ObservationPlace.
 * Returns:
 * - ObservationPlace on success
 * - null if the place is definitively unknown
 * - undefined if the lookup is unavailable (transient failure)
 * This signature matches the ResolverInput.resolvePlace type.
 */
export async function resolvePlaceForResolver(cityId: string): Promise<ObservationPlace | null | undefined> {
  const result = await resolvePlace(cityId);
  if (result.ok) return result.place;
  if (result.reason === 'unknown') return null;
  return undefined; // unavailable
}
