# Hugewitch Canonical Contract

This document is the single source of truth for application architecture. All changes must keep this contract accurate.

---

## 1. Source-of-Truth Rules

| Fact | Source of Truth | Notes |
|------|----------------|-------|
| Active tab | `tab-state.ts` (Alpine store via `tab-changed` event) | URL param `tab` |
| Observation instant (UTC) | `observation-state.ts` (`_instantUtc`) | URL param `date` |
| Observation place | `observation-state.ts` (`_place`) | URL param `place` |
| Chart-tab person selection | URL param `?person=pb_id` + JSON fetch to `/api/chart` | No session storage |
| People-tab selection set | URL params `?people=pb_id1,pb_id2` + HTMX fetch to `/api/people` | No session storage |
| People records | PocketBase `people` collection | Server-owned via HTMX; no local cache |
| Profile default place | PocketBase `profile.default_observation_place` | Fallback: `FALLBACK_PLACE_ID` (NYC) |
| Natal chart data | Starluck `natal` endpoint | Cached on the person record (`people.chart` + `chart_birth_hash`) |
| Observation chart | Starluck `natal` via `/api/observation-chart` | Cached in PocketBase `natal_cache` |
| Transit forecast | Starluck `forecast` via `/api/forecast` | Cached in PocketBase `transit_cache` |
| Mundane forecast | Starluck `forecast` with `targets=transiting` via `/api/mundane` | Cached in PocketBase `transit_cache` |
| Transiting body sign | Starluck `positions` via `/api/positions` | Daily samples, interpolated at the span peak; no cache (person-independent) |

**Astrology provider (provisional):** Starluck is the current source of truth for chart data. We reserve the right to switch providers — upstream's CLA assigns all contribution IP to MythLabs S.R.L. and permits relicensing, which we do not accept. The provider sits behind the `/api/*` routes and is not part of the frontend contract.

---

## 2. One Owner Per Fact

| Fact | Live Owner (in-memory) | URL Projection | Server Source |
|------|------------------------|----------------|---------------|
| Active tab | `tab-state.ts` → `current` | `tab` | None |
| Observation instant | `observation-state.ts` → `_instantUtc` | `date` | None |
| Observation place | `observation-state.ts` → `_place` | `place` | Profile default → fallback |
| Chart person | URL param `?person=pb_id` + JSON fetch to `/api/chart` | `person` | PocketBase `people` record + cached chart |
| Chart sub-view | URL param `?chart_type=` (`natal` \| `transit` \| `biwheel` \| `trail` \| `ephemeris` \| `table`) | `chart_type` | None (default `biwheel`) |
| People selection | URL params `?people=pb_id1,pb_id2` + HTMX | `people` (comma-separated, PB order) | Server-owned via HTMX; no local Alpine store |
| Filter groups | URL params (`transit_filters`, `people_filters`) | Same params | None |
| Transits view state | URL params (`transit_filters`, `transit_orb`, `transit_open`, `transit_span`) | Same params | None |
| People calendar filters | URL param `people_filters` (live) | `people_filters` (enabled tokens) | None |
| People records | Server-owned via HTMX | IDs only (in `people` URL param) | PocketBase `people` (authoritative) |

**Rule:** No other code reads DOM or scrapes state. All state flows: DOM event → store mutation → (canonical URL write).

---

## 3. Persistence Per Fact

**Rule:** The URL is the only persistence mechanism for application state. There is no session storage or localStorage for application state. Server-side data (people, charts, forecasts) is persisted in PocketBase.

---

## 4. URL Precedence (Resolver Order)

For each parameter, the resolver picks the first valid value in this order:

1. **URL query parameter** (if present and valid)
2. **Profile default** (place only)
3. **Hardcoded fallback** (place: NYC `5128581`; date: `now`; tab: `chart`)

**Special rules:**
- `tab`: Unknown URL tab → warning → fallback `chart`
- `date`: Invalid URL date → warning → `now`
- `place`: Unverifiable URL place → warning → profile → fallback
- `person` (Chart tab): Unknown URL person → warning → first person
- `people` (People tab): Unknown URL IDs → warning (each) → empty

---

## 5. Bootstrap Sequence (Numbered, Must Not Reorder)

```text
1. Register stores (synchronous)
   1a. registerObservationStore()
   1b. registerFilterStores()
   1c. registerNotifications()

2. Restore PocketBase session
   await restoreSession()         // auth cookie → user record

3. Initialize URL state (async barrier)
   await initUrlState()
      3a. Capture initial URL (no write)
      3b. registerTabState()      // listen for tab-changed before first apply
      3c. Parallel: loadPeopleSafely() + loadProfileDefaultPlace()
      3d. resolveUrlState()       // URL-only resolution with defaults
      3e. applyResolvedState()    // write to stores
      3f. Surface resolver warnings
      3g. setupTriggers()         // subscribe to future changes
      3h. startConsumers()        // dispatch people:init
      3i. Release barrier (lifecycle = AppLifecycle.READY)
      3j. writeCanonicalUrl()     // FIRST canonical write uses RESOLVED state

4. Register Chart person store (after barrier, uses resolved person)
   registerChartPerson(onChart, onError, resolved.peopleChartPersonId)

5. Alpine.start()

6. HTMX error handlers
```

**Invariant:** No consumer (Chart, People calendar) starts before step 3j completes. The first URL write uses `resolved.*`, not a re-read of stores.

---

## 6. API Contracts

### `GET /api/chart?person=pb_id` — Natal chart for a person (Chart tab)
**Response (200):**
```json
{ "person": { /* PocketBase people record */ }, "chart": { /* Starluck natal response */ } }
```
**Caching:** the chart is cached on the person record (`people.chart` + `chart_birth_hash`). On a cache hit the server returns the stored chart; on a miss it calls Starluck natal and stores the result.
**Errors:** 400 (missing person id), 401 (unauthenticated), 404 (unknown person), 502 (Starluck HTTP error), 500 (exception)
**Auth:** Cookie-based (credentials: include)

### `POST /api/chart` — Natal chart for raw birth data (People calendar)
**Request:**
```json
{
  "birth_date": "YYYY-MM-DD",
  "birth_time": "HH:MM",
  "birth_city_id": "geonames_id"
}
```
**Response (200):**
```json
{ "chart": { /* Starluck natal response */ } }
```
**Errors:** 400 (validation), 502 (Starluck HTTP error), 500 (exception)
**Auth:** Cookie-based (credentials: include)

### `POST /api/observation-chart` — Chart for observation instant + place
**Request:**
```json
{ "instantUtc": "ISO-UTC", "placeId": "geonames_id" }
```
**Response (200):** `{ "chart": { /* Starluck natal response */ } }`
**Caching:** `natal_cache` in PocketBase. `X-Cache: HIT|MISS` and `X-Cache-Key` headers.
**Errors:** 400 (validation), 502, 500
**Auth:** Cookie-based

### `POST /api/forecast` — Transit forecast
**Request:**
```json
{
  "chart": { "location": { "lat": number, "lon": number }, /* rest of natal chart */ },
  "start": "YYYY-MM-DD",
  "days": 1..365,
  "step_hours": 1..24 (optional, default 1),
  "timezone": "IANA" (optional, default UTC)
}
```
**Response (200):** Starluck forecast response (array of transit hits). Each hit carries `is_retrograde` (the transiting body), `natal_retrograde` (the natal body's fixed retro flag), and `speed` (the transiting body's longitude speed, degrees/day, negative = retrograde).
**Caching:** `transit_cache` in PocketBase. `X-Cache: HIT|MISS` and `X-Cache-Key` headers.
**Errors:** 400 (validation), 502, 500
**Auth:** Cookie-based

### `GET /api/mundane?start=&days=&step_hours=` — Planet-to-planet (mundane) forecast
**Query:** `start` (YYYY-MM-DD), `days` (1..365), `step_hours` (optional, default 1)
**Response (200):** `{ "transits": [ /* Starluck TransitHit[] */ ] }` — `transit`/`natal` are the two bodies of the pair; `natal_house` is `0`; `is_retrograde` is the `transit` body's flag and `natal_retrograde` is the `natal` body's flag. The People calendar's motion filter treats a pair as Retrograde when either body is retrograde. The People calendar's `people_orb` and `mundaneSpan` are display controls; they do not change the API request.
**Caching:** `transit_cache` in PocketBase, key `v1:mundane:<start>:<days>:<step_hours>:<timezone>`. `X-Cache: HIT|MISS` and `X-Cache-Key` headers.
**Errors:** 400 (validation), 502, 500
**Auth:** Cookie-based

### Starluck `POST /api/v1/positions` — Body motion series (transit trail data)
No Astro route exposes this yet; the trail layer consumes it directly when built. Call it through the existing Starluck client, do not recompute astrology in the frontend.
**Request:**
```json
{
  "start_date": "ISO local datetime",
  "timezone": "IANA",
  "days": 1..365,
  "step_hours": 1..744,
  "bodies": ["Mercury", "Mars"]
}
```
`bodies` is optional; omitted means every body. `step_hours` is uniform across bodies.
**Response (200):** `{ "start_utc", "end_utc", "step_hours", "bodies": { "<Body>": { "t": [epoch seconds], "lon": [deg], "speed": [deg/day] } } }` — structure of arrays per body, `lon`/`speed` rounded to 4 decimals, `speed < 0` = retrograde.
**No cache.** Pure function of the request; cheap enough to call per window.

### Starluck `POST /api/v1/stations` — Retrograde/direct stations in a window
No Astro route exposes this yet.
**Request:**
```json
{
  "start_date": "ISO local datetime",
  "timezone": "IANA",
  "days": 1..365,
  "step_hours": 1..168 (optional, default 6),
  "bodies": ["Mercury", "Mars"]
}
```
**Response (200):** `{ "start_utc", "end_utc", "stations": [{ "body", "when_utc", "lon", "station": "retrograde"|"direct", "speed" }] }`, sorted by time. `lon` is the station degree; `speed` is the bracketed crossing (near zero).
**Rules:** a sign flip of the measured speed counts only if the new sign persists for at least 5 days (drops osculating wobble). **TrueNode is excluded by default** — its osculating speed flips sign on a loop but the node is treated as always retrograde; request it explicitly in `bodies` to see those flips.
**No cache.**

### `POST /api/positions` — Body motion series (transit trail data)
**Request:**
```json
{ "start": "YYYY-MM-DD", "timezone": "IANA", "days": 1..365, "step_hours": 1..744, "bodies": ["Mercury"] }
```
`bodies` optional (all bodies when omitted). `start` is local midnight in `timezone`.
**Response (200):** Starluck `PositionsResponse` — `{ start_utc, end_utc, step_hours, bodies: { "<Body>": { t: [epoch s], lon: [deg], speed: [deg/day] } } }`. `speed < 0` = retrograde.
**Caching:** none — pure function, cheap upstream. `X-Cache` not set.
**Errors:** 400 (validation), 502, 500
**Auth:** Cookie-based (superuser or user session).

### `POST /api/stations` — Retrograde/direct stations in a window
**Request:** `{ "start", "timezone", "days", "step_hours" (default 6), "bodies"? }`
**Response (200):** Starluck `StationsResponse` — `{ start_utc, end_utc, stations: [{ body, when_utc, lon, station: "retrograde"|"direct", speed }] }`.
**Rules:** 5-day dwell guard; TrueNode excluded unless requested in `bodies`.
**Caching:** none. **Errors:** 400, 502, 500. **Auth:** Cookie-based.

### `GET /api/cities?q=` — City search
**Response:** `{ "cities": [{ id, label, latitude, longitude, timezone }] }`

### `GET /api/people` — People list fragment / JSON
**Query:** `mode=checkbox|radio` (fragment), `view=table` (bulk rows), `view=csv` (settings CSV field), `format=json` (records for the calendar), `people=id1,id2` (selection), `person=id` (Chart tab), `select=all|none`, `from=form` (selection change → sets `HX-Push-Url`)
**Response:** HTML fragment (default) or `{ "people": [...] }` for `format=json`
**Auth:** Cookie-based; 401 when unauthenticated

### `POST /api/people/import` — Apply the settings CSV field
**Request:** form-encoded `people_csv`, or JSON `{ "text": "..." }`
**Response (200):** the CSV editor fragment — the canonical export of `people` plus any lines that failed
**Semantics:** upsert by name (existing name → update birth fields, new name → create); never deletes; a place that does not resolve is reported and the line is handed back, not written
**Events:** `HX-Trigger-After-Swap` fires `people:refresh` and `notify` (success/warning toast)
**Errors:** 400 (invalid request), 500
**Auth:** Cookie-based

### `POST /api/people` — Create a person
**Request:** `{ name, birth_date, birth_time, birth_city, birth_city_id, birth_city_tz?, birth_lat?, birth_lon?, color? }`
**Response (201):** `{ "person": { id, name } }`
**Errors:** 400 (validation), 409 (duplicate name), 500

### `PATCH /api/people/:id` — Update a person
**Request:** JSON or form-encoded subset of the person fields (e.g. `color`)
**Response (200):** updated people fragment (`mode=checkbox|radio`) or table rows (`view=table`)
**Errors:** 400, 500

### `DELETE /api/people/:id` — Remove a person
**Response (200):** updated people fragment or table rows
**Errors:** 400, 500

---

## 7. Cache Identity and Age Policy

| Cache | Key | Invalidation | Max Age | Location |
|-------|-----|--------------|---------|----------|
| Natal chart (person) | `chart_birth_hash = `${birth_date}\|${birth_time}\|${birth_city_id}`` | Birth data change → hash mismatch → recompute | N/A (stored on the person record) | PocketBase `people.chart` |
| Observation chart | `v1:<hash of wallDate\|wallTime\|timezone\|lat\|lon>` | Input change → key mismatch → recompute | N/A | PocketBase `natal_cache` |
| Transit forecast | `v1:<chart hash>:<start>:<days>:<step_hours>:<timezone>` | Input change → key mismatch → recompute | N/A | PocketBase `transit_cache` |
| Mundane forecast | `v1:mundane:<start>:<days>:<step_hours>:<timezone>` | Input change → key mismatch → recompute | N/A | PocketBase `transit_cache` |
| People list | PocketBase record ID | Server-owned via HTMX | N/A (authoritative) | Server (no client cache) |
| Observation place | GeoNames ID | N/A (resolved via `/api/cities`) | N/A | In-memory `observation-state.ts` |

**Rule:** Starluck is the source of truth for all astrology. The frontend never computes aspects, houses, or planetary positions. Aspect orbs are defined server-side in Starluck's `ASPECTS_DEG`; do not duplicate. The People calendar's `people_orb` is a display filter over the server-returned hits; it does not redefine the aspect orb.

---

## 8. Rendering Boundaries

| Component | Responsibility | Data Source | Notes |
|-----------|----------------|-------------|-------|
| `index.astro` | Layout, tab bar, store registration, bootstrap | — | Only page; all components are islands |
| `BiwheelChart` | Chart sub-views: Natal (single radix wheel), Transit (transiting planets in natal houses/angles), Biwheel (inner natal + outer observation), Trail (transiting bodies over natal houses with motion trails and station markers from `/api/positions` + `/api/stations`, no aspect lines), Ephemeris (grid of the same bodies over the `trail_span` window from the same two endpoints, stations highlighted), Table (the natal tables alone, single instance); aspect lines, tooltips, day panel | Inner: `/api/chart?person=pb_id` (JSON; person selected via URL param `?person=pb_id`), Outer: `/api/observation-chart` (instant+place), Day panel: `/api/forecast` | Uses vendored `astrochart` UMD global. One fetch bundle (inner + outer + forecast hits) is cached client-side and shared by all three sub-views; switching `chart_type` re-renders from cache. |
| `PeopleView` | People list rendered server-side via HTMX; add/edit/delete/bulk actions | People selection via URL params `?people=pb_id1,pb_id2`; calendar filters via URL param `?people_filters=` (no Alpine store); Calendar uses `/api/forecast` per person and `/api/mundane` for the mundane layer; orb slider via `?people_orb=`; `mundaneSpan` toggle |
| `ProfileSettings` | Auth, profile default place, sign out | PocketBase auth, `/api/cities` for place picker | |
| `PeopleBulkTab` | Bulk people table + CSV import/export field | `/api/people?view=table`, `/api/people?view=csv`, `/api/people/import` | The CSV field is a **projection** of `people`, not a store: the server renders it from PocketBase and the import route writes back through the people API |
| `Header` | Date/time pickers, place picker, tab indicator | `observationStore()`, `tab-state.ts` | |
| `ResultTabs` | Tab buttons, dispatch `tab-changed` | `TAB_DOM_IDS` | |
| `TransitsTab` | Transits list rendered server-side via HTMX; orb readout via Alpine; the URL owns the window, orb, filters and open accordions | `/fragments/transits` (HTML fragment); chart and forecast resolved server-side | Rows carry their span as `data-span` JSON for the tooltip |
| `TransitSearchTab` | The same forecast as one flat table, no grouping by transiting body, sorted by peak; a search box filters the rendered rows client-side | `/fragments/transit-search` (HTML fragment); the same `loadTransitsData` as the Transits tab | Own view state (`transit-search_*`) so the two tabs are independent; rows carry `data-search` for the client-side match |

**Fragment routes:** HTML fragments are `.astro` pages under `src/pages/fragments`, rendered server-side and swapped in by HTMX. They have no layout, so the response is the fragment alone. The middleware returns 401 for `/fragments/*` when unauthenticated, and each fragment calls `requireUser()` itself. Fragments read their state from the page URL HTMX sends in `HX-Current-URL` (see `src/lib/htmx.ts`), because the controls write the URL and ask for a refresh rather than passing parameters.

`/fragments/transits` is the reference implementation: `src/pages/fragments/transits.astro` is a page partial (`export const partial = true`) that loads the data and renders the markup, `src/components/transits/TransitPlanet.astro` is the accordion, and `src/lib/transits-data.ts` supplies the domain data plus the two groupings (`groupByPlanet`, `groupByAspect`) a template cannot express. Formatting, glyphs, zebra striping and the retrograde/combust marks are decided in the template, not in TypeScript.

`/fragments/transit-search` follows the same shape: `src/lib/transits-data.ts` also parses the tab's own parameters (`parseTransitSearchParams`) and sorts the spans by peak (`sortByPeak`), and `src/components/transits/TransitSearchTable.astro` renders the flat table.

Both transit tabs share one view script, `src/scripts/transit-view.ts`. `initTransitView(config)` takes the tab key, URL prefix, element ids and refresh event, so the window wheel, orb slider, filter fieldsets, location select, row tooltip and (for the search tab) the client-side query filter are written once. The Transits tab passes `accordions: true`; the search tab passes `queryId`.

**Transit signs:** Starluck's forecast hits carry no longitude, so a span's `sign` is the transiting body's sign at its peak, read from the `positions` series (`attachSigns` in `src/lib/transits.ts`). The series is sampled daily and interpolated, which is accurate to ~0.05° for the fastest body. Signs are decoration: a failed positions call leaves the list intact, unsigned.

**Legacy fragment path:** `/api/people` still returns HTML built by string concatenation in `src/lib/people-fragment.ts`. New fragments belong in `src/pages/fragments`.

**Data flow for Chart tab:**
```
person selected via URL param `?person=pb_id` → chart-person.ts fetches `/api/chart?person=pb_id` → server resolves person + cached chart (Starluck on miss) → { person, chart } → chartPerson Alpine store (header projection) + onChart(chartJson) → BiwheelChart.renderChartTab() → chart:person-loaded event
observation change → observationStore.subscribe() → syncUrl() → BiwheelChart.observationUnsubscribe → renderBiwheel() → POST /api/observation-chart → outer chart → POST /api/forecast → day panel
```

**Data flow for People tab:**
```
People selection via URL params `?people=pb_id1,pb_id2` → HTMX fetches people list from `/api/people` → server-rendered people HTML → PeopleView renders selection UI → for each selected person: POST /api/forecast (natal chart) → render calendar; mundane layer: GET /api/mundane (targets=transiting) → render calendar; `people_orb` narrows the span (bracketing samples kept), `mundaneSpan` switches peak day vs orb window
```

---

## 9. Styling

Styles live in `src/styles/` as Sass partials, `@use`d by `index.scss`. Component `<style lang="scss">` blocks are scoped by Astro and may use mixins, but not global placeholders or `@extend`.

**Layers, in order of preference:**

| Layer | Use for | Where |
|-------|---------|-------|
| Tokens (CSS custom properties) | Values: colors, radii, type, breakpoints | `src/styles/tokens/` |
| Mixins | Parameterized declaration blocks and media queries | `src/styles/mixins/` |
| Utility classes | Visibility/layout primitives applied in markup (`.sr-only`, `.visually-hidden`) | `src/styles/_utilities.scss` |
| Component classes | Named things with modifiers (`.button`, `.button--default`) | `src/styles/_*.scss` |
| Astro components | Anything that implies markup (`Button.astro`) | `src/components/` |

**Rules:**

- **No `@extend`.** It is global, order-dependent, cannot cross `@media`, and does not survive Astro scoping. Use a mixin or a class.
- **Tokens for values.** Do not repeat literal radii, panel colors or the button font shorthand in partials. Radius scale: `--radius-xs` 2px, `--radius-sm` 4px, `--radius-md` 8px, `--radius-lg` 9px, `--radius-xl` 12px, `--radius-2xl` 1rem. Panel colors: `--color-panel` (#222), `--color-panel-raised` (#292929). Button label font: `--font-button`.
- **Mixins for declaration blocks.** `mixins/breakpoints` (`compact`), `mixins/surface` (`panel`, `bordered`, `divider`), `mixins/buttons` (`button-bordered`, `button-text-link`). Import with `@use 'mixins/<name>'` and call `@include <name>.<mixin>`.
- **Media queries use the `compact` mixin.** Media queries cannot resolve CSS variables, so `tokens/breakpoints.$compact` is the single source and `mixins/breakpoints` wraps it.
- **Buttons:** prefer `Button.astro`; the button mixins exist only for markup that cannot use the component (dialogs, bulk editor, fieldset actions).
- **No new CSS frameworks or CSS-in-JS.** Astro, Alpine, HTMX and Sass only.
- **Astro symbols are text glyphs, never emoji.** Append U+FE0E (variation selector-15) to every astrological symbol so it renders as a glyph in the UI font instead of a colour emoji. `src/lib/glyphs.ts` does this for the shared maps; the chart's `SIGN_GLYPHS` does it for the wheel. Do not introduce a symbol without it.

---

## 10. URL Parameter Contract (Ratified)

```text
/?tab=chart&person=pb_id&chart_type=natal&date=ISO_UTC&place=geonames_id
/?tab=calendar&people=pb_id,pb_other_id&people_filters=aspect:trine,motion:Direct&date=ISO_UTC&place=geonames_id
/?tab=settings
```

- `person` = single Chart-tab selection (exactly one), selected via URL param, chart fetched via HTMX
- `chart_type` = Chart-tab sub-view: `natal` | `transit` | `biwheel` | `trail` | `ephemeris` | `table`. Absent = `biwheel`. Written only on the Chart tab; unknown values warn and fall back to `biwheel`. `trail` and `ephemeris` read the view param `trail_span` (1/3/6/12/18/24/36 months, default 3).
- `people` = People-tab selection set (comma-separated, PB order), server-owned via HTMX + URL
- `people_filters` = People-tab calendar filters, comma-separated enabled tokens (`group:name`, e.g. `natal:Sun`, `aspect:trine`, `motion:Direct`, `mundaneTransits`, `mundaneSpan`). Absent = transit-config defaults. Written only on the People tab. `mundaneSpan` shows the full orb window for mundane rows instead of the peak day.
- `transit_filters` = Transits-tab filters, same token format as `people_filters`. Absent = transit-config defaults.
- `transit_orb` = Transits-tab orb limit in degrees (`0`–`1.6`). Absent = `MAX_ORB`.
- `people_orb` = People-tab orb limit in degrees (`0.1`–`1.6`). Absent = `MAX_ORB`. Display filter: the span is the days within this orb of exact; the samples bracketing the exact crossing are always kept. In span mode (`mundaneSpan`) it is the orb window width; in peak mode it is a filter.
- `transit_open` = Transits-tab open accordions, comma-separated transiting planet names.
- `transit_span` = Transits-tab window in months (`1`–`12`). Absent = `DEFAULT_SPAN_MONTHS`.
- `transit-search_filters` = Transit-search-tab filters, same token format as `people_filters`. Absent = transit-config defaults. Independent of `transit_filters`.
- `transit-search_orb` = Transit-search-tab orb limit in degrees (`0`–`1.6`). Absent = `MAX_ORB`.
- `transit-search_span` = Transit-search-tab window in months (`1`–`12`). Absent = `DEFAULT_SPAN_MONTHS`.
- `transit-search_q` = Transit-search-tab query. The list is filtered client-side from the rendered rows, so the parameter is read by the view script, not the fragment route.
- `date` = observation instant UTC (ISO, seconds precision)
- `place` = GeoNames city ID
- `tab` = chart | calendar | transits | search | settings (`people` is a legacy alias for `calendar`)

**Do not rename** `person` ↔ `people` during cleanup. The distinction is intentional.

**HTMX note:** People and chart person selections flow through URL query parameters. HTMX swaps server-rendered fragments (people list); `/api/chart` returns JSON and Alpine renders the chart header from it. Alpine does not maintain client-side copies of the URL selections.

---

## 11. Invariants

1. **Single URL writer:** Only `url-state.ts` calls `history.replaceState` or builds canonical URLs. View-local parameters (`transit_*`) are written through `setViewParam()` there.
2. **Initialization barrier:** No URL write before `lifecycle = AppLifecycle.READY` (step 3i).
3. **First write uses resolved state:** Step 3j writes `resolved.*`, not store re-reads.
4. **Starluck is source of truth:** No client-side astrology computation. A transit's sign is read from Starluck's `positions` series, never derived from the natal longitude and the aspect angle.
5. **Aspects from Starluck:** Pass returned aspect list to renderer; do not recompute.
6. **Chart cusps:** Equal 30° from ASC (`cusps[i] = (ASC + i*30) % 360`), not whole-sign.
7. **URL-only persistence:** Application state is persisted only in the URL (no session storage or localStorage).
8. **Error identity:** Errors carry enough context to distinguish auth expiry, validation, network, server error.
9. **No duplicate loaders:** `loadPeopleSafely` at bootstrap validates URL IDs; `/api/people` is the single server-side list source.
10. **Request abortion:** In-flight requests aborted on tab change, person change, observation change.
11. **Styling layers:** Tokens for values, mixins for parameterized declarations, classes for named things, components for markup. No `@extend`.

---

## 12. Known Issues (Tracked for Phase 1)

1. **Duplicate people loader:** `loadPeopleSafely()` in bootstrap + `syncFromPb()` after barrier both load from PB. **RESOLVED** - peopleList moved to HTMX + URL; server owns people list.
2. **Chart-person stale-response race:** `loadChart()` aborts previous request but cache-hit returns before abort check. **RESOLVED** - chartPerson moved to URL + JSON fetch; chart cached on the person record.
3. **Calendar birth-edit:** No request abortion when person's birth data changes mid-flight.
4. **Profile default place:** `default_observation_place` migration not applied; city selector not bound to `onCityChange()`.
5. **Broken legacy route:** `/calendar` route exists but is orphaned.
6. **Environment-dependent auth:** Behavior differs between local and Docker (PocketBase URL resolution).
7. **Error identity:** Some errors lack context (e.g., "Unable to save person" without reason).
8. **API boundary duplication:** Chart tab calls `/api/chart`, People tab re-fetches natal for forecast. **PARTIALLY RESOLVED** - Chart tab now uses HTMX; People tab list is server-rendered via `/api/people` (Phase 1 complete).

---

*This contract must be updated with every architectural change. If a change violates this contract, either update the contract first or reject the change.*