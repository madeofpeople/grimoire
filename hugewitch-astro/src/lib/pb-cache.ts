// Shared PocketBase cache for Kerykeion-derived results.
//
// Both the transit forecast and the observation chart are fully determined by
// their inputs, so the cache key is a hash of those inputs and the payload is
// the Kerykeion response stored verbatim. The key format is a cache contract:
// changing it invalidates every stored row.

import { createHash } from 'node:crypto';
import type PocketBase from 'pocketbase';

const HASH_LENGTH = 16;

/** Short SHA-256 of a cache input string. */
export function shortHash(input: string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, HASH_LENGTH);
}

/**
 * A cache key. Bump the version when Kerykeion's aspect set, orbs, or response
 * shape changes: cached rows are keyed by it, so a bump invalidates them all.
 */
export function cacheKey(version: string, input: string): string {
  return `${version}:${shortHash(input)}`;
}

/**
 * Read one payload field from a cache row. A cache read must never fail the
 * request: no row and an unavailable PocketBase both mean "compute it".
 */
export async function cacheGet<T>(
  pb: PocketBase,
  collection: string,
  userId: string,
  key: string,
  field: string,
): Promise<T | null> {
  try {
    const row = await pb
      .collection(collection)
      .getFirstListItem(pb.filter('user = {:user} && key = {:key}', { user: userId, key }));
    const value = (row as Record<string, unknown>)[field];
    return value ? (value as T) : null;
  } catch {
    return null;
  }
}

/**
 * Best-effort cache row insert. A unique-index violation on a concurrent miss
 * is expected, and the caller already has the result to return.
 */
export async function cachePut(
  pb: PocketBase,
  collection: string,
  row: Record<string, unknown>,
): Promise<void> {
  try {
    await pb.collection(collection).create(row);
  } catch {
    // Ignored: the caller already has the result.
  }
}
