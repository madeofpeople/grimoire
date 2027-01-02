"""G3 — Forecast and endpoint performance.

Each scenario runs in its own subprocess so RSS is isolated. The parent
aggregates timings and peak memory. Run ``python g3_forecast.py`` for the full
suite, or ``python g3_forecast.py --scenario NAME`` for one scenario.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from datetime import timedelta

from common import (
    ACTIVE_POINTS,
    FORECAST_START,
    NATAL,
    TRANSIT_POINTS,
    bench,
    make_natal,
    rss_mb,
    write_result,
)

SCENARIOS = [
    "natal",
    "forecast_30d_1h",
    "forecast_365d_1h",
    "forecast_30d_1h_norefine",
    "mundane_30d",
    "positions_30d_24h",
    "stations_365d_6h",
]


def _ephemeris(days: int, step_type: str, step: int, max_hours: int | None = None):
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
        active_points=TRANSIT_POINTS,
    )
    if max_hours is not None:
        kwargs["max_hours"] = max_hours
    return EphemerisDataFactory(**kwargs)


def _forecast(days: int, refine: bool, max_hours: int | None = None) -> dict:
    from kerykeion import TransitsTimeRangeFactory
    from kerykeion.settings.config_constants import PREDICTIVE_ACTIVE_ASPECTS

    natal = make_natal("P")

    def run():
        ef = _ephemeris(days, "hours", 1, max_hours=max_hours)
        t0 = time.perf_counter()
        points = ef.get_ephemeris_data_as_astrological_subjects()
        t1 = time.perf_counter()
        tr = TransitsTimeRangeFactory(
            natal_chart=natal,
            ephemeris_data_points=points,
            active_points=TRANSIT_POINTS,
            active_aspects=PREDICTIVE_ACTIVE_ASPECTS,
        )
        events = tr.get_transit_events(refine_exact_moments=refine)
        t2 = time.perf_counter()
        return {
            "samples": len(points),
            "events": len(events.events),
            "ephemeris_s": round(t1 - t0, 4),
            "transit_s": round(t2 - t1, 4),
            "total_s": round(t2 - t0, 4),
        }

    return run()


def scenario(name: str) -> dict:
    if name == "natal":
        from kerykeion import AspectsFactory
        from kerykeion.settings.config_constants import DEFAULT_ACTIVE_ASPECTS

        def run():
            subject = make_natal("P")
            aspects = AspectsFactory.single_chart_aspects(
                subject,
                active_points=ACTIVE_POINTS,
                active_aspects=DEFAULT_ACTIVE_ASPECTS,
            )
            return {"aspects": len(aspects.aspects)}

        stats = bench(run, repeats=5)
        return {"scenario": name, "stats": stats, "rss_mb": round(rss_mb(), 1)}

    if name == "forecast_30d_1h":
        stats = bench(lambda: _forecast(30, True), repeats=2)
        return {"scenario": name, "stats": stats, "rss_mb": round(rss_mb(), 1)}

    if name == "forecast_365d_1h":
        stats = bench(lambda: _forecast(365, True, max_hours=9000), repeats=1)
        return {"scenario": name, "stats": stats, "rss_mb": round(rss_mb(), 1)}

    if name == "forecast_30d_1h_norefine":
        stats = bench(lambda: _forecast(30, False), repeats=2)
        return {"scenario": name, "stats": stats, "rss_mb": round(rss_mb(), 1)}

    if name == "mundane_30d":
        from kerykeion import MundaneAspectFactory

        def run():
            res = MundaneAspectFactory.from_iso_range("2026-01-01", "2026-01-31")
            return {"aspects": len(res.aspects)}

        stats = bench(run, repeats=2)
        return {"scenario": name, "stats": stats, "rss_mb": round(rss_mb(), 1)}

    if name == "positions_30d_24h":
        def run():
            ef = _ephemeris(30, "days", 1)
            data = ef.get_ephemeris_data()
            return {"samples": len(data)}

        stats = bench(run, repeats=2)
        return {"scenario": name, "stats": stats, "rss_mb": round(rss_mb(), 1)}

    if name == "stations_365d_6h":
        from kerykeion import RetrogradeStationFactory

        def run():
            res = RetrogradeStationFactory.from_iso_range("2026-01-01", "2026-12-31")
            return {"stations": len(res.stations)}

        stats = bench(run, repeats=2)
        return {"scenario": name, "stats": stats, "rss_mb": round(rss_mb(), 1)}

    raise SystemExit(f"unknown scenario: {name}")


def cold_start() -> dict:
    code = (
        "import time, resource, sys;"
        "t0=time.perf_counter();"
        "from kerykeion import AstrologicalSubjectFactory;"
        "t1=time.perf_counter();"
        "s=AstrologicalSubjectFactory.from_iso_utc_time("
        "name='C', iso_utc_time='1990-01-01T17:00:00', lat=40.7128, lng=-74.006,"
        "tz_str='America/New_York', houses_system_identifier='P', online=False);"
        "t2=time.perf_counter();"
        "v=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss;"
        "print(f'{t1-t0:.4f},{t2-t1:.4f},{v/1024/1024 if sys.platform==\"darwin\" else v/1024:.1f}')"
    )
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=True)
    import_s, natal_s, rss = out.stdout.strip().split(",")
    return {"import_s": float(import_s), "first_natal_s": float(natal_s), "rss_mb": float(rss)}


def main() -> dict:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scenario")
    args = parser.parse_args()

    if args.scenario:
        print(json.dumps(scenario(args.scenario)))
        return {}

    results = []
    for name in SCENARIOS:
        out = subprocess.run(
            [sys.executable, __file__, "--scenario", name],
            capture_output=True,
            text=True,
            check=True,
        )
        results.append(json.loads(out.stdout.strip().splitlines()[-1]))

    cold = cold_start()
    payload = {"scenarios": results, "cold_start": cold}
    write_result("g3_forecast", payload)

    print(f"Cold start: import={cold['import_s']:.2f}s first_natal={cold['first_natal_s']:.3f}s rss={cold['rss_mb']}MB")
    for r in results:
        s = r["stats"]
        print(f"{r['scenario']}: median={s['median_s']}s p95={s['p95_s']}s rss={r['rss_mb']}MB result={s['result']}")
    return payload


if __name__ == "__main__":
    main()
