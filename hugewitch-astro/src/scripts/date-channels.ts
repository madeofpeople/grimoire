// Thin adapter over the shared observation store.
// The observation store owns the single UTC instant; this module provides
// the legacy channel API for backward compatibility during migration.

import { Temporal } from 'temporal-polyfill';
import { observationStore, subscribe as subscribeObservation } from './observation-state';
import { formatLocalDate, instantToWall, wallToInstant } from '../lib/observation-time';

// Map channel names to the observation store (all channels share the same instant)
const channelListeners = new Map<string, Set<(date: string) => void>>();

function getListeners(name: string): Set<(date: string) => void> {
  let listeners = channelListeners.get(name);
  if (!listeners) {
    listeners = new Set();
    channelListeners.set(name, listeners);
  }
  return listeners;
}

function getPlaceTimezone(): string {
  const place = observationStore().place;
  return place?.timezone ?? 'America/New_York';
}

function notifyChannel(name: string, date: string): void {
  const listeners = channelListeners.get(name);
  if (listeners) {
    for (const listener of listeners) listener(date);
  }
}

// Initialize the adapter: subscribe to observation changes
let observationUnsubscribe: (() => void) | null = null;
function ensureObservationSubscription(): void {
  if (observationUnsubscribe) return;
  observationUnsubscribe = subscribeObservation((observation) => {
    const tz = getPlaceTimezone();
    const localDate = formatLocalDate(observation.instantUtc, tz);
    // Notify all channels with the new local date
    for (const [name, listeners] of channelListeners) {
      if (listeners.size > 0) {
        for (const listener of listeners) listener(localDate);
      }
    }
  });
}

/**
 * Set the date for a channel. Updates the shared observation instant.
 * The value is expected to be a local date in the observation place timezone.
 * Preserves the current wall time (R5: date-only picker preserves time).
 */
export function setDate(name: string, value: string): void {
  ensureObservationSubscription();
  console.log('[date-channels] setDate', { name, value });
  const tz = getPlaceTimezone();
  const currentInstant = observationStore().instantUtc;

  // Parse the new local date as YYYY-MM-DD
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return;

  // R5: Preserve the current wall time (hour, minute, second)
  const wall = instantToWall(currentInstant, tz);
  wall.year = year;
  wall.month = month;
  wall.day = day;

  // Convert back to instant, handling DST gaps/ambiguity
  const result = wallToInstant(wall, tz);
  if (!result.ok) {
    console.warn('[date-channels] Invalid wall time (spring-forward gap):', value);
    return;
  }

  observationStore().setInstant(result.instantUtc);
  // The observation subscription will notify all channels
}

/**
 * Subscribe to date changes for a channel.
 */
export function subscribeToDate(name: string, listener: (date: string) => void): () => void {
  ensureObservationSubscription();
  const listeners = getListeners(name);
  listeners.add(listener);
  console.log('[date-channels] subscribeToDate', { name, listenerCount: listeners.size });

  // Immediately deliver current date
  const tz = getPlaceTimezone();
  const currentInstant = observationStore().instantUtc;
  const localDate = formatLocalDate(currentInstant, tz);
  listener(localDate);

  return () => {
    listeners.delete(listener);
  };
}

/**
 * Get the current date for a channel (local date in observation place timezone).
 */
export function getDate(name: string): string {
  ensureObservationSubscription();
  const tz = getPlaceTimezone();
  const currentInstant = observationStore().instantUtc;
  return formatLocalDate(currentInstant, tz);
}