import { createHash } from 'node:crypto';

export interface CacheEntry {
  data: unknown;
  timestamp: number;
  accessOrder: number;
}

export interface CacheLookup {
  entry: CacheEntry;
  expired: boolean;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

const MAX_ENTRIES = 100;
const TTL_MS = 10 * 60 * 1000; // 10 minutes
const HASH_LENGTH = 16;
let accessCounter = 0;

/**
 * Deterministic hash of the chart fields Starluck's forecast depends on.
 * Key order is normalized by construction (JSON.stringify without a replacer,
 * so nested key order depends on object property order, which we control
 * via sorted iteration when building the canonical object).
 */
function hashChart(chart: Record<string, unknown>): string {
  const canonical: Record<string, unknown> = {};

  const planets = chart?.planets as Record<string, Record<string, unknown>> | undefined;
  if (planets) {
    const sortedPlanets: Record<string, unknown> = {};
    for (const [name, data] of Object.entries(planets).sort(([a], [b]) => a.localeCompare(b))) {
      sortedPlanets[name] = { lon: data.lon, retro: data.retro, house: data.house };
    }
    canonical.planets = sortedPlanets;
  }

  const houses = chart?.houses as number[] | undefined;
  if (houses) canonical.houses = houses;

  const angles = chart?.angles as Record<string, unknown> | undefined;
  if (angles) {
    const sortedAngles: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(angles).sort(([a], [b]) => a.localeCompare(b))) {
      sortedAngles[name] = value;
    }
    canonical.angles = sortedAngles;
  }

  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, HASH_LENGTH);
}

export function buildCacheKey(
  chart: Record<string, unknown>,
  start: string,
  days: number,
  stepHours: number,
  timezone: string
): string {
  return `${hashChart(chart)}:${start}:${days}:${stepHours}:${timezone}`;
}

export function lookupCache(key: string): CacheLookup | null {
  const entry = cache.get(key);
  if (!entry) return null;
  const expired = Date.now() - entry.timestamp > TTL_MS;
  if (!expired) entry.accessOrder = ++accessCounter;
  return { entry, expired };
}

export function setCacheEntry(key: string, data: unknown): void {
  if (cache.size >= MAX_ENTRIES && !cache.has(key)) {
    let oldestKey: string | null = null;
    let oldestOrder = Infinity;
    for (const [k, v] of cache.entries()) {
      if (v.accessOrder < oldestOrder) {
        oldestOrder = v.accessOrder;
        oldestKey = k;
      }
    }
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { data, timestamp: Date.now(), accessOrder: ++accessCounter });
}

export function getInflight(key: string): Promise<unknown> | undefined {
  return inflight.get(key);
}

export function setInflight(key: string, promise: Promise<unknown>): void {
  inflight.set(key, promise);
}

export function clearInflight(key: string): void {
  inflight.delete(key);
}