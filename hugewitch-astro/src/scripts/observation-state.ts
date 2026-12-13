import type { Observation, ObservationPlace } from '../types/app-state';
import { changePlaceKeepingWallTime, parseInstantToUtc } from '../lib/observation-time';

let _instantUtc: string | null = null;
let _place: ObservationPlace | null = null;
const _subscribers = new Set<(observation: Observation) => void>();

let _defaultPlaceProvider: (() => Promise<string | null>) | null = null;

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

function normalizeInstant(instantUtc: string): string | null {
  const parsed = parseInstantToUtc(instantUtc);
  if (!parsed) return null;
  return parsed;
}

function notify(): void {
  const observation: Observation = {
    instantUtc: _instantUtc!,
    place: _place,
  };
  for (const listener of _subscribers) {
    listener(observation);
  }
}

/**
 * Get the current observation.
 */
export function getObservation(): Observation {
  if (!_instantUtc) {
    // Default to current browser instant in UTC
    _instantUtc = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  return { instantUtc: _instantUtc, place: _place };
}

/**
 * Get the singleton observation store instance.
 */
export function observationStore(): ObservationStore {
  return {
    get instantUtc() {
      return getObservation().instantUtc;
    },
    get place() {
      return getObservation().place;
    },
    setInstant,
    setPlace,
    changePlace,
    subscribe,
  };
}

/**
 * Register the observation store with an optional default place provider.
 * Must be called before any consumer reads the observation.
 */
export function registerObservationStore(defaultPlaceProvider?: () => Promise<string | null>): void {
  if (defaultPlaceProvider) {
    _defaultPlaceProvider = defaultPlaceProvider;
  }
  // Initialize with default instant if not already set
  if (!_instantUtc) {
    _instantUtc = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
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
  _instantUtc = normalized;
  notify();
}

/**
 * Set the observation place directly (used for initial load).
 */
function setPlace(place: ObservationPlace): void {
  _place = place;
  notify();
}

/**
 * Change the observation place while preserving the wall date/time.
 * Implements the DST handling: rejects spring-forward gaps, uses later occurrence for ambiguity.
 */
function changePlace(place: ObservationPlace): { ok: boolean; ambiguous: boolean } {
  const current = getObservation();
  if (!current.place) {
    _place = place;
    notify();
    return { ok: true, ambiguous: false };
  }

  const result = changePlaceKeepingWallTime(current.instantUtc, current.place.timezone, place.timezone);

  if (!result.ok) {
    // Spring-forward gap: keep the previous place
    return { ok: false, ambiguous: false };
  }

  _place = place;
  _instantUtc = result.instantUtc;
  notify();
  return { ok: true, ambiguous: result.ambiguous };
}

/**
 * Subscribe to observation changes.
 * Immediately delivers the current observation to the new subscriber.
 */
export function subscribe(listener: (observation: Observation) => void): () => void {
  _subscribers.add(listener);
  // Immediately deliver current observation
  listener(getObservation());
  return () => {
    _subscribers.delete(listener);
  };
}

/**
 * Type for the default place provider (resolved from Profile/Settings).
 * Implemented in chunk 09; returns null until then.
 */
export type DefaultPlaceProvider = () => Promise<string | null>;