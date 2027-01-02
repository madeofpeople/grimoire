"""Shared fixtures and helpers for the Kerykeion swap testbed.

The testbed is isolated: it installs Kerykeion in its own venv and never
imports the Astro app. Each gate script (g1..g4) writes a JSON result under
``results/`` and prints a short human summary.
"""

from __future__ import annotations

import json
import statistics
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

RESULTS_DIR = Path(__file__).parent / "results"

# Spec's active points (KERYKEION_SWAP_SPEC.md §Points).
ACTIVE_POINTS = [
    "Sun",
    "Moon",
    "Mercury",
    "Venus",
    "Mars",
    "Jupiter",
    "Saturn",
    "Uranus",
    "Neptune",
    "Pluto",
    "True_North_Lunar_Node",
    "True_South_Lunar_Node",
    "Chiron",
    "Pars_Fortunae",
    "Ascendant",
    "Medium_Coeli",
    "Descendant",
    "Imum_Coeli",
]

ANGLES = {"Ascendant", "Medium_Coeli", "Descendant", "Imum_Coeli"}

# Transiting points for forecast: exclude angles. Angles are location-dependent
# and change every sample, so including them produces spurious "transiting
# Ascendant trine Mars" events.
TRANSIT_POINTS = [p for p in ACTIVE_POINTS if p not in ANGLES]

# 1990-01-01 12:00 America/New_York == 17:00 UTC (EST, UTC-5).
NATAL = {
    "name": "Testbed",
    "iso_utc_time": "1990-01-01T17:00:00",
    "lat": 40.7128,
    "lng": -74.0060,
    "tz_str": "America/New_York",
}

HOUSE_SYSTEMS = {"EQUAL": "A", "PLACIDUS": "P", "WHOLE": "W"}

FORECAST_START = datetime(2026, 1, 1, tzinfo=timezone.utc)


def make_natal(houses: str = "P", active_points: list[str] | None = None):
    from kerykeion import AstrologicalSubjectFactory

    return AstrologicalSubjectFactory.from_iso_utc_time(
        name=NATAL["name"],
        iso_utc_time=NATAL["iso_utc_time"],
        lat=NATAL["lat"],
        lng=NATAL["lng"],
        tz_str=NATAL["tz_str"],
        houses_system_identifier=houses,
        active_points=active_points or ACTIVE_POINTS,
        online=False,
    )


def rss_mb() -> float:
    """Peak resident set size in MB (macOS reports bytes, Linux KB)."""
    import resource

    value = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return value / (1024 * 1024) if sys.platform == "darwin" else value / 1024


def bench(fn: Callable[[], Any], repeats: int = 3) -> dict:
    """Run *fn* *repeats* times and return timing stats plus the last result."""
    times: list[float] = []
    result = None
    for _ in range(repeats):
        t0 = time.perf_counter()
        result = fn()
        times.append(time.perf_counter() - t0)
    ordered = sorted(times)
    p95 = ordered[min(len(ordered) - 1, int(round(0.95 * (len(ordered) - 1))))]
    return {
        "median_s": round(statistics.median(times), 4),
        "p95_s": round(p95, 4),
        "min_s": round(min(times), 4),
        "max_s": round(max(times), 4),
        "repeats": repeats,
        "result": result,
    }


def write_result(name: str, payload: dict) -> Path:
    RESULTS_DIR.mkdir(exist_ok=True)
    path = RESULTS_DIR / f"{name}.json"
    path.write_text(json.dumps(payload, indent=2, default=str))
    return path


def forecast_range(days: int, step_type: str = "hours", step: int = 1):
    start = FORECAST_START
    end = start + timedelta(days=days)
    return start, end
