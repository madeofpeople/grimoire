"""G4 — Edge cases that block the swap.

1. 1-day forecast window: are non-perfecting transits returned, and is
   ``exact_moment`` clamped to the window boundary?
2. Transiting angles: do Ascendant/MC pollute forecast events?
3. 36-month trail: ``EphemerisDataFactory`` max_days limit.
4. ``people_orb`` span narrowing: can the orb at the boundaries be derived
   linearly from ``min_orb`` + ``orb_rate``?
5. Concurrency: 4 parallel forecasts behind ``EPHEMERIS_LOCK``.
6. ``PlanetaryPhenomenaFactory`` at ``exact_moment`` (combust enrichment).
"""

from __future__ import annotations

import concurrent.futures
import time
from datetime import datetime, timedelta, timezone

from common import (
    ACTIVE_POINTS,
    FORECAST_START,
    NATAL,
    TRANSIT_POINTS,
    make_natal,
    write_result,
)

ASPECT_ANGLES = {
    "conjunction": 0.0,
    "opposition": 180.0,
    "trine": 120.0,
    "square": 90.0,
    "sextile": 60.0,
}


def _ephemeris(days: int, step_type: str = "hours", step: int = 1, max_days: int | None = None, max_hours: int | None = None, active_points: list[str] | None = None):
    from kerykeion import EphemerisDataFactory

    start = FORECAST_START
    end = start + timedelta(days=days)
    kwargs = dict(
        start_datetime=start,
        end_datetime=end,
        step_type=step_type,
        step=step,
        lat=NATAL["lat"],
        lng=NATAL["lng"],
        tz_str=NATAL["tz_str"],
        houses_system_identifier="P",
        active_points=active_points or TRANSIT_POINTS,
    )
    if max_days is not None:
        kwargs["max_days"] = max_days
    if max_hours is not None:
        kwargs["max_hours"] = max_hours
    return EphemerisDataFactory(**kwargs)


def _forecast(days: int, active_points: list[str], refine: bool = True):
    from kerykeion import TransitsTimeRangeFactory
    from kerykeion.settings.config_constants import PREDICTIVE_ACTIVE_ASPECTS

    natal = make_natal("P")
    ef = _ephemeris(days, "hours", 1, max_hours=9000 if days >= 365 else None, active_points=active_points)
    points = ef.get_ephemeris_data_as_astrological_subjects()
    tr = TransitsTimeRangeFactory(
        natal_chart=natal,
        ephemeris_data_points=points,
        active_points=active_points,
        active_aspects=PREDICTIVE_ACTIVE_ASPECTS,
    )
    return natal, points, tr.get_transit_events(refine_exact_moments=refine)


def orb_between(lon1: float, lon2: float, aspect: str) -> float:
    diff = abs((lon1 - lon2 + 180.0) % 360.0 - 180.0)
    return abs(diff - ASPECT_ANGLES[aspect])


def check_one_day() -> dict:
    start = FORECAST_START
    end = start + timedelta(days=1)
    natal, points, events = _forecast(1, TRANSIT_POINTS)
    _, _, events_with_angles = _forecast(1, ACTIVE_POINTS)

    clamped = 0
    inside = 0
    no_bounds = 0
    for e in events.events:
        exact = datetime.fromisoformat(e.exact_moment)
        if exact <= start:
            clamped += 1
        else:
            inside += 1
        if e.applying_start is None and e.separating_end is None:
            no_bounds += 1

    angle_events = [
        f"{e.p1_name} {e.aspect} {e.p2_name}"
        for e in events_with_angles.events
        if e.p1_name in {"Ascendant", "Medium_Coeli", "Descendant", "Imum_Coeli"}
    ]

    return {
        "events_no_angles": len(events.events),
        "events_with_angles": len(events_with_angles.events),
        "exact_clamped_to_start": clamped,
        "exact_inside_window": inside,
        "no_applying_or_separating": no_bounds,
        "transiting_angle_events": len(angle_events),
        "transiting_angle_sample": angle_events[:5],
    }


def check_36_month_trail() -> dict:
    start = FORECAST_START
    end = start + timedelta(days=1095)
    out: dict = {}
    try:
        ef = _ephemeris(1095, "days", 1)
        out["default"] = {"ok": True, "samples": len(ef.get_ephemeris_data())}
    except Exception as exc:
        out["default"] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}

    try:
        ef = _ephemeris(1095, "days", 1, max_days=1200)
        out["max_days_override"] = {"ok": True, "samples": len(ef.get_ephemeris_data())}
    except Exception as exc:
        out["max_days_override"] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}

    try:
        ef = _ephemeris(1095, "hours", 24, max_hours=30000)
        out["hours_step24"] = {"ok": True, "samples": len(ef.get_ephemeris_data())}
    except Exception as exc:
        out["hours_step24"] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    return out


def check_orb_narrowing() -> dict:
    natal, points, events = _forecast(30, TRANSIT_POINTS)
    by_time = {p.iso_formatted_utc_datetime: p for p in points}

    def point_lon(subject, name: str) -> float | None:
        attr = name.lower()
        p = getattr(subject, attr, None)
        return None if p is None else p.abs_pos

    checked = 0
    max_error = 0.0
    errors = []
    for e in events.events:
        if e.applying_start is None or e.separating_end is None or e.orb_rate is None:
            continue
        if e.p1_name not in TRANSIT_POINTS or e.p2_name not in TRANSIT_POINTS:
            continue
        start_sub = by_time.get(e.applying_start)
        end_sub = by_time.get(e.separating_end)
        if start_sub is None or end_sub is None:
            continue
        natal_lon = point_lon(natal, e.p2_name)
        start_lon = point_lon(start_sub, e.p1_name)
        end_lon = point_lon(end_sub, e.p1_name)
        if natal_lon is None or start_lon is None or end_lon is None:
            continue
        actual_start = orb_between(start_lon, natal_lon, e.aspect)
        actual_end = orb_between(end_lon, natal_lon, e.aspect)
        exact = datetime.fromisoformat(e.exact_moment)
        start_dt = datetime.fromisoformat(e.applying_start)
        end_dt = datetime.fromisoformat(e.separating_end)
        pred_start = e.min_orb + abs(e.orb_rate) * abs((exact - start_dt).total_seconds()) / 86400.0
        pred_end = e.min_orb + abs(e.orb_rate) * abs((end_dt - exact).total_seconds()) / 86400.0
        err = max(abs(actual_start - pred_start), abs(actual_end - pred_end))
        errors.append(err)
        max_error = max(max_error, err)
        checked += 1
        if checked >= 50:
            break

    return {
        "events_checked": checked,
        "max_linear_error_deg": round(max_error, 4),
        "mean_linear_error_deg": round(sum(errors) / len(errors), 4) if errors else None,
    }


def check_concurrency() -> dict:
    def one(_):
        t0 = time.perf_counter()
        _forecast(30, TRANSIT_POINTS)
        return time.perf_counter() - t0

    t0 = time.perf_counter()
    serial = [one(i) for i in range(4)]
    serial_wall = time.perf_counter() - t0

    t0 = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        parallel = list(pool.map(one, range(4)))
    parallel_wall = time.perf_counter() - t0

    return {
        "serial_wall_s": round(serial_wall, 3),
        "parallel_wall_s": round(parallel_wall, 3),
        "speedup": round(serial_wall / parallel_wall, 2) if parallel_wall else None,
        "serial_each_s": [round(x, 3) for x in serial],
        "parallel_each_s": [round(x, 3) for x in parallel],
    }


def check_phenomena() -> dict:
    from kerykeion import AstrologicalSubjectFactory, PlanetaryPhenomenaFactory

    subject = AstrologicalSubjectFactory.from_iso_utc_time(
        name="Phenomena",
        iso_utc_time="2026-01-01T00:00:00",
        lat=NATAL["lat"],
        lng=NATAL["lng"],
        tz_str=NATAL["tz_str"],
        houses_system_identifier="P",
        online=False,
    )
    ph = PlanetaryPhenomenaFactory.from_subject(subject)
    phases = {p.name: p.solar_phase for p in ph.phenomena}
    return {"solar_phases": phases, "has_cazimi": "cazimi" in phases.values()}


def main() -> dict:
    payload = {
        "one_day": check_one_day(),
        "trail_36m": check_36_month_trail(),
        "orb_narrowing": check_orb_narrowing(),
        "concurrency": check_concurrency(),
        "phenomena": check_phenomena(),
    }
    write_result("g4_edges", payload)

    print("1-day:", payload["one_day"])
    print("36m trail:", payload["trail_36m"])
    print("orb narrowing:", payload["orb_narrowing"])
    print("concurrency:", payload["concurrency"])
    print("phenomena:", payload["phenomena"])
    return payload


if __name__ == "__main__":
    main()
