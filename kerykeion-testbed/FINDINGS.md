# Kerykeion Testbed — Findings (G0–G4)

**Verdict: GO, with spec corrections.** Kerykeion 7.0.0 (`libephemeris`) is fast
enough and its API covers the swap. The spec has four factual errors and four
design gaps that must be fixed before Phase 1.

Environment: Python 3.12, `kerykeion==7.0.0`, `BACKEND_NAME=libephemeris`,
ephemeris data bundled (no download, no tier config). All points including
Chiron, nodes, and Pars Fortunae work out of the box.

---

## G1 — API contract (42 PASS, 4 DELTA)

| Spec claim | 7.0.0 reality |
|---|---|
| `download_leb2_for_tier("base", groups=[...])` | Does not exist. Use `download_swisseph_data(target, skip_asteroids=False)` or `python -m kerykeion.swisseph_setup`. |
| `LIBEPHEMERIS_PRECISION` tiers (`base`/`medium`/`extended`) | No tier/group API in 7.0.0. libephemeris data is bundled. |
| `StationModel` in `kerykeion.schemas.models` | Lives in `kerykeion.retrograde_stations.factory` (also top-level export). |
| `MundaneAspectModel` in `kerykeion.schemas.models` | Lives in `kerykeion.mundane_aspects.factory` (also top-level export). |

Confirmed as specified: `from_iso_utc_time`, `single_chart_aspects`,
`dual_chart_aspects`, `EphemerisDataFactory`, `TransitsTimeRangeFactory`,
`get_transit_events(refine_exact_moments=True)`, `MundaneAspectFactory.from_iso_range`,
`RetrogradeStationFactory.from_iso_range`, `ChartDataFactory.create_natal_chart_data`,
`PREDICTIVE_ACTIVE_ASPECTS` (5 aspects @ 3°), `DEFAULT_ACTIVE_ASPECTS`,
`ALL_ACTIVE_ASPECTS`, `DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS` (`Sun`/`Moon` 1.5°),
`DEFAULT_ACTIVE_POINTS` (omits `Pars_Fortunae` and `True_South_Lunar_Node`).

Other deltas:
- `PlanetaryPhenomenaFactory.from_subject(subject)` takes a subject, not `from_iso_range`.
- `KerykeionPointModel.house` is a string (`"First_House"`), not `1..12`.
- `EphemerisDataFactory` limits: `max_days=730`, `max_hours=8760`, `max_minutes=525600`.
- `TransitEventModel.exact_moment` is non-optional `str`; `applying_start` /
  `separating_end` are `Optional[str]`.

## G2 — Natal parity

- House systems: `EQUAL` (`A`) gives equal 30° from ASC; `PLACIDUS` (`P`) gives
  Placidus; `WHOLE` (`W`) gives whole-sign (first cusp 0°, not ASC). All match
  the spec's mapping.
- Natal aspects: 48 with the spec's active points + default orbs (Starluck: 29).
  The difference is angles, Chiron, nodes, and Pars Fortunae.
- `dual_chart_aspects` works (93 aspects) — this is the clean biwheel/transit
  wheel path; do not rely on 1-day `/forecast` for wheel aspect lines.
- Moon phase: `lunar_phase.moon_phase_name` + `degrees_between_s_m`.
- Sect: `is_diurnal` → `DAY`/`NIGHT`.
- `ChartDataFactory.create_natal_chart_data` works.

## G3 — Performance (isolated subprocesses)

| Scenario | Median | RSS |
|---|---|---|
| Natal (subject + aspects) | 0.4 ms | 55 MB |
| Forecast 30d @ 1h | 0.59 s | 166 MB |
| Forecast 365d @ 1h | 7.0 s | **1.24 GB** |
| Forecast 30d @ 1h, no refine | 0.53 s | 166 MB |
| Mundane 30d | 0.03 s | 52 MB |
| Positions 30d @ 24h | 0.08 s | 56 MB |
| Stations 365d @ 6h | 0.014 s | 52 MB |
| Cold start | import 0.15 s, first natal 2 ms | 52 MB |

- 365d @ 1h fails by default: 8761 inclusive samples > `max_hours=8760`.
  Pass `max_hours=9000` (or use 364 days).
- `refine_exact_moments` costs ~0.03 s on 30d — keep it on.

## G3b — Lighter paths

| Path | Time (365d @ 1h) | RSS |
|---|---|---|
| Unchunked subjects | 6.9 s | 1251 MB |
| **Chunked 30d windows + merge** | **5.9 s** | **218 MB** |
| `get_ephemeris_data()` dicts | 4.7 s | 654 MB |
| **`iter_ephemeris_data()` streaming** | **4.1 s** | **58 MB** |

- `get_ephemeris_data()` dicts **cannot** feed `TransitsTimeRangeFactory`
  (`TypeError: missing field 'name'`). Do not use it for forecast.
- Chunked forecast: 18694 raw events → 18424 merged vs 18411 unchunked
  (0.07% difference). Use 30-day chunks and a boundary merge pass.
- `iter_ephemeris_data()` streams one sample at a time — use it for `/positions`
  (30d @ 24h: 0.15 s, 54 MB).

## G4 — Edge cases

1. **1-day window / biwheel:** 63 events without angles. 15 of 63 have
   `exact_moment` clamped to the window start; 18 have both `applying_start`
   and `separating_end` `None`. Non-perfecting transits **are** returned, but
   `exact_moment` is not a true perfection for ~24% of them. Do not use
   `exact_moment` blindly for the day panel; detect clamped events
   (`exact_moment <= window_start` or both bounds `None`).
2. **Transiting angles:** including Ascendant/MC/Descendant/IC in the ephemeris
   active points produces 325 events vs 63 (232 spurious transiting-angle
   events). **Exclude angles from the transiting active points**; keep them on
   the natal side only.
3. **36-month trail:** `EphemerisDataFactory` default `max_days=730` rejects
   1095 days. Pass `max_days=1200` (or `max_hours=30000` for hourly). The
   frontend schema already allows `days: 1..1095`.
4. **`people_orb` narrowing:** linear approximation from `min_orb` + `orb_rate`
   has mean error 0.92° and max 2.76°. It is **not** accurate enough to narrow
   spans. Either filter by `peakOrb` (like `transit_orb`) or attach a sampled
   orb series.
5. **Concurrency:** 4 parallel 30d forecasts take 2.07 s vs 1.93 s serial
   (speedup 0.93). `EPHEMERIS_LOCK` serializes. Run multiple uvicorn workers or
   accept serialization.
6. **Phenomena:** `solar_phase` ∈ `cazimi`, `combust`, `under_the_beams`, `free`.
   Build a subject at `exact_moment` and call `from_subject`.

---

## G5 — Comparison vs current provider (Starluck)

Same chart, same windows. Starluck is over HTTP localhost (keep-alive);
Kerykeion is in-process. The sidecar will add ~1–3 ms HTTP overhead.

### Performance

| Scenario | Starluck (HTTP) | Kerykeion (in-process) |
|---|---|---|
| Natal | 2.9 ms | 0.4 ms |
| Forecast 30d @ 1h | 0.46 s | 0.59 s |
| Forecast 365d @ 1h | 5.95 s | 7.0 s (5.9 s chunked) |
| Mundane 30d | 0.27 s | 0.03 s |
| Positions 30d @ 24h | 0.0036 s | 0.08 s |
| Stations 365d @ 6h | 0.08 s | 0.014 s |

Kerykeion is faster for natal, mundane, and stations; ~1.3× slower for
forecast; slower for positions (0.08 s vs 0.004 s, still sub-200 ms).

### Payload and semantics

| | Starluck | Kerykeion |
|---|---|---|
| Forecast 30d @ 1h | 9533 hits, 2.1 MB | 1513 events (5 aspects), 380 KB |
| Forecast 365d @ 1h | 157,283 hits, 35 MB | 18,411 events (5 aspects) |
| Natal aspects | 29 (10 types incl. decile/tredecile) | 48 (5 types) / 64 (10 types with `ALL_ACTIVE_ASPECTS`) |
| Forecast aspects | 13 types (incl. decile/tredecile) | 5 (`PREDICTIVE`) / 11 (`ALL`) |
| Natal house | int `1..12` | string `"First_House"` |
| Forecast shape | enriched hit | event; sidecar must enrich |
| Stations 365d | 20 | 18 |
| Mundane 30d | 4749 sampled hits | 28 exact aspects |

### Semantic differences to decide

1. **Aspect vocabulary:** Kerykeion has no `decile` or `tredecile`. Starluck
   emits both in natal and forecast, and the frontend `minorAspects`
   (`transit-config.ts`) includes both. The swap drops them unless the UI
   removes those filters.
2. **Forecast aspect set:** Starluck emits 13 types; Kerykeion's
   `PREDICTIVE_ACTIVE_ASPECTS` is 5. Passing `ALL_ACTIVE_ASPECTS` gives 11 types
   (4356 events on 30d) but uses 2° minor orbs instead of Starluck's 1.6° cap.
3. **Forecast model:** Starluck returns per-sample hits; Kerykeion returns
   grouped events with exact moments. The event model is much smaller (380 KB
   vs 2.1 MB on 30d) but requires the `transits.ts` rewrite.
4. **Mundane:** Starluck returns sampled hits (4749 on 30d); Kerykeion returns
   exact perfections only (28). The spec already drops `mundaneSpan`.
5. **Natal aspect count:** 48 vs 29 — Kerykeion includes angles, Chiron, nodes,
   and Pars Fortunae with different orbs.
6. **Point names:** frontend filters use `TrueNode` / `PartOfFortune`; Kerykeion
   uses `True_North_Lunar_Node` / `Pars_Fortunae`. Map at the sidecar boundary.

---

## G6 — Numerical accuracy vs Starluck

Starluck (pyswisseph `.se1`) vs Kerykeion 7.0.0 (libephemeris), 2,435 samples
every 30 days from 1900 to 2100:

| Body | Max delta |
|---|---|
| Sun | 0.15 arcsec |
| Moon | 2.17 arcsec |
| Mercury | 0.31 arcsec |
| Venus | 0.18 arcsec |
| Mars | 0.11 arcsec |
| Jupiter | 0.03 arcsec |
| Saturn | 0.02 arcsec |
| Uranus | 0.01 arcsec |
| Neptune | 0.45 arcsec |
| Pluto | 0.00 arcsec |
| True Node | 0.14 arcsec |
| Chiron | 642 arcsec (~0.18°) |

Angles/cusps: < 2 arcsec at 2050/2100; 0 at 1900–2026. Speeds: < 0.0001°/day.
Retrograde flags: 0 disagreements across the 2,435 samples. Chiron is the
outlier (different asteroid source). All deltas are far below astrological
significance (orbs are degrees).

---

## Spec corrections required

1. **Backend/tiers:** remove the `LIBEPHEMERIS_PRECISION` tier table and
   `download_leb2_for_tier`. 7.0.0 bundles libephemeris data; no download step.
2. **Model imports:** `StationModel` → `kerykeion.retrograde_stations.factory`;
   `MundaneAspectModel` → `kerykeion.mundane_aspects.factory`.
3. **Phenomena:** `PlanetaryPhenomenaFactory.from_subject(subject)`.
4. **House type:** `point.house` is a string (`"First_House"`); normalize in the
   sidecar or migrate the frontend.
5. **Forecast limits:** 365d @ 1h needs `max_hours=9000`; 36-month trail needs
   `max_days=1200`.
6. **Transiting points:** exclude angles from the ephemeris active points.
7. **1-day / non-perfecting:** define the fallback when `exact_moment` is
   clamped to the window boundary.
8. **`people_orb`:** change to `peakOrb` filtering or add sampled orbs.
9. **Biwheel:** use `dual_chart_aspects` for wheel aspect lines.
10. **Lighter paths:** chunk forecasts (30d) and stream `/positions` with
    `iter_ephemeris_data()`.
11. **Aspect vocabulary:** remove `decile` / `tredecile` from `minorAspects`
    (Kerykeion does not support them), or accept their loss.
12. **Forecast aspect set:** decide `PREDICTIVE_ACTIVE_ASPECTS` (5) vs
    `ALL_ACTIVE_ASPECTS` (11) — Starluck currently emits 13 types.

## Recommended sidecar design

- `/natal`: `from_iso_utc_time` + `single_chart_aspects`; `dual_chart_aspects`
  for biwheel.
- `/forecast`: 30-day chunks of `EphemerisDataFactory` → `TransitsTimeRangeFactory`
  → merge boundary events; transiting `active_points` without angles.
- `/positions`: `iter_ephemeris_data()` streaming into `{bodies: {name: {t, lon, speed}}}`.
- `/mundane`: `MundaneAspectFactory.from_iso_range`.
- `/stations`: `RetrogradeStationFactory.from_iso_range`.
- Enrichment: snap `exact_moment` to the nearest ephemeris sample for
  `retrograde`/`speed`; build a subject at `exact_moment` for `solar_phase`.
