// Thin adapter over the shared observation store.
// The observation store owns the single UTC instant; this module provides
// the legacy channel API for backward compatibility during migration.

import { Temporal } from 'temporal-polyfill';
import { observationStore, subscribe as subscribeObservation } from './observation-state';
import { formatLocalDate, instantToWall, wallToInstant, type WallTime } from '../lib/observation-time';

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
 * The local wall-clock fields of the shared observation, in the observation
 * place timezone.
 */
export interface LocalDateTime {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
  hour: number;  // 0-23
  minute: number; // 0-59
}

/**
 * Get the current local date and time of the shared observation.
 */
export function getDateTime(): LocalDateTime {
  ensureObservationSubscription();
  const tz = getPlaceTimezone();
  const wall = instantToWall(observationStore().instantUtc, tz);
  return { year: wall.year, month: wall.month, day: wall.day, hour: wall.hour, minute: wall.minute };
}

/**
 * Set the local wall-clock date and time of the shared observation.
 * The value is interpreted in the observation place timezone and keeps the
 * current second, matching the date-only setter.
 * Returns false when the wall time does not exist (spring-forward gap).
 */
export function setDateTime(value: LocalDateTime): boolean {
  ensureObservationSubscription();
  const tz = getPlaceTimezone();
  const currentInstant = observationStore().instantUtc;
  const current = instantToWall(currentInstant, tz);

  const wall: WallTime = {
    year: value.year,
    month: value.month,
    day: value.day,
    hour: value.hour,
    minute: value.minute,
    second: current.second,
  };

  const result = wallToInstant(wall, tz);
  if (!result.ok) {
    console.warn('[date-channels] Invalid wall time (spring-forward gap):', value);
    return false;
  }

  observationStore().setInstant(result.instantUtc);
  return true;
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