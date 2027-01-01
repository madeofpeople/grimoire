import type { Observation, ObservationPlace } from '../types/app-state';
import { changePlaceKeepingWallTime, parseInstantToUtc } from '../lib/observation-time';
import { createStore } from '../lib/store';

/**
 * The observation store interface.
 */
export interface ObservationStore {
  instantUtc: string;
  place: ObservationPlace | null;
  setInstant(instantUtc: string): void;
  setPlace(place: ObservationPlace): void;
  changePlace(place: ObservationPlace): { ok: boolean; ambiguous: boolean };
  subscribe(listener: (observation: Observation) => void): () => void;
}

/** Second precision: the canonical URL format is 'YYYY-MM-DDTHH:mm:ssZ'. */
function nowInstantUtc(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

// The instant starts as the current browser instant, created on the first read
// so importing this module never freezes a timestamp.
const store = createStore<Observation>(() => ({ instantUtc: nowInstantUtc(), place: null }));

function normalizeInstant(instantUtc: string): string | null {
  return parseInstantToUtc(instantUtc);
}

function samePlace(a: ObservationPlace | null, b: ObservationPlace | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.label === b.label &&
    a.latitude === b.latitude &&
    a.longitude === b.longitude &&
    a.timezone === b.timezone
  );
}

/**
 * Get the current observation.
 */
export function getObservation(): Observation {
  return store.get();
}

/**
 * Get the singleton observation store instance.
 */
export function observationStore(): ObservationStore {
  return {
    get instantUtc() {
      return store.get().instantUtc;
    },
    get place() {
      return store.get().place;
    },
    setInstant,
    setPlace,
    changePlace,
    subscribe,
  };
}

/**
 * Register the observation store.
 * Must be called before any consumer reads the observation.
 */
export function registerObservationStore(): void {
  // Read eagerly so the default instant exists before the first consumer asks.
  store.get();
}

/**
 * Set the observation instant (UTC).
 * Validates and normalizes the instant to seconds precision.
 */
function setInstant(instantUtc: string): void {
  const normalized = normalizeInstant(instantUtc);
  if (!normalized) {
    console.warn('[observation-store] Invalid instant rejected:', instantUtc);
    return;
  }
  const current = store.get();
  if (current.instantUtc === normalized) return;
  store.set({ ...current, instantUtc: normalized });
}

/**
 * Set the observation place directly (used for initial load).
 */
function setPlace(place: ObservationPlace): void {
  const current = store.get();
  if (samePlace(current.place, place)) return;
  store.set({ ...current, place });
}

/**
 * Change the observation place while preserving the wall date/time.
 * Implements the DST handling: rejects spring-forward gaps, uses later occurrence for ambiguity.
 */
function changePlace(place: ObservationPlace): { ok: boolean; ambiguous: boolean } {
  const current = store.get();
  if (!current.place) {
    store.set({ ...current, place });
    return { ok: true, ambiguous: false };
  }

  const result = changePlaceKeepingWallTime(current.instantUtc, current.place.timezone, place.timezone);

  if (!result.ok) {
    // Spring-forward gap: keep the previous place
    return { ok: false, ambiguous: false };
  }

  store.set({ instantUtc: result.instantUtc, place });
  return { ok: true, ambiguous: result.ambiguous };
}

/**
 * Subscribe to observation changes.
 * Immediately delivers the current observation to the new subscriber.
 */
export function subscribe(listener: (observation: Observation) => void): () => void {
  return store.subscribe(listener);
}

/**
 * Type for the default place provider (resolved from Profile/Settings).
 * Implemented in chunk 09; returns null until then.
 */
export type DefaultPlaceProvider = () => Promise<string | null>;
