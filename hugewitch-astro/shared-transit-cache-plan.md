# Shared Transit Cache Plan

## Goal
Add server-side caching to `/api/forecast.ts` so both People calendar and Biwheel chart reuse Starluck forecast responses for identical inputs.

## Problem
- People calendar and Biwheel chart both call `/api/forecast` independently
- Same chart + date range → duplicate Starluck requests
- 502 errors under concurrent load (Starluck overwhelmed)

## Solution
In-memory LRU cache in `forecast.ts` keyed by deterministic hash of all forecast inputs.

---

## Cache Key Composition

```
cacheKey = `${chartHash}:${start}:${days}:${step_hours}:${timezone}`
```

**chartHash**: SHA-256 of canonical chart data (truncated to 16 chars)
- `chart.planets` (lon, retro, house)
- `chart.houses` (12 cusps)
- `chart.angles` (ASC, MC)
- Sorted keys for determinism

**Other params**: Direct from validated input (already normalized in route)

---

## Cache Structure

```typescript
interface CacheEntry {
  data: any;           // Full Starluck forecast response
  timestamp: number;   // Date.now() for TTL
  accessOrder: number; // Incrementing counter for LRU
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<any>>(); // Dedupe simultaneous requests
```

---

## Configuration

| Constant | Value | Rationale |
|----------|-------|-----------|
| `MAX_ENTRIES` | 100 | ~30 MB worst case (100 × 300 KB) |
| `TTL_MS` | 10 min (600,000 ms) | Transits for past dates are immutable |
| `HASH_LENGTH` | 16 | 64-bit collision resistance sufficient |

---

## Algorithm

### On Request
1. Validate input → build `cacheKey`
2. **Check cache**: if exists and not expired → return with `X-Cache: HIT`
3. **Check inflight**: if same key being fetched → `await inflight[key]`
4. **Fetch**: call `postStarluck`, store promise in `inflight`
5. On success: store in cache, evict LRU if > `MAX_ENTRIES`, remove from inflight
6. On error: remove from inflight, don't cache
7. Return with `X-Cache: MISS` (or `STALE` if served expired entry during fetch)

### LRU Eviction
- Track `accessOrder` counter incremented on every cache access (hit or write)
- When `cache.size > MAX_ENTRIES`: delete entry with lowest `accessOrder`

### TTL
- On cache hit: if `Date.now() - entry.timestamp > TTL_MS` → treat as miss (but can serve stale while revalidating in background)

---

## Response Headers

| Header | Values | Purpose |
|--------|--------|---------|
| `X-Cache` | `HIT`, `MISS`, `STALE`, `BYPASS` | Debugging in DevTools |
| `X-Cache-Key` | `<truncated key>` | Verify key composition |

---

## Concurrency

- `inflight` Map deduplicates simultaneous identical requests
- Only one Starluck call per unique key at a time
- Other waiters `await` the same promise

---

## Memory Profile (Internal Tool, 4GB RAM)

| Scenario | Entries | Est. Memory |
|----------|---------|-------------|
| 3 people × 5 ranges × 2 step sizes | 30 | ~9 MB |
| 10 people × 10 ranges | 100 (max) | ~30 MB |
| **Worst case (100 entries × 400 KB)** | 100 | **~40 MB** |

Well within 4GB limit.

---

## Implementation Files

- **Primary**: `hugewitch-astro/src/pages/api/forecast.ts`
- **Helper**: `hugewitch-astro/src/lib/forecast-cache.ts` (optional, for reuse)

---

## Testing Checklist

- [ ] Same request twice → second returns `X-Cache: HIT`
- [ ] Different timezone → different cache entry
- [ ] Different step_hours → different cache entry
- [ ] Concurrent identical requests → single Starluck call
- [ ] LRU eviction works when > 100 entries
- [ ] TTL expiry forces refetch
- [ ] Biwheel chart + People calendar share cache (verify via headers)

---

## Future Considerations

- **Redis** if scaling to multi-instance deployment
- **Persistent cache** (disk) for restarts — low priority for internal tool
- **Cache warming** on app startup for common date ranges
- **Metrics** endpoint: `/api/forecast/cache/stats` → `{ size, hits, misses, evictions }`