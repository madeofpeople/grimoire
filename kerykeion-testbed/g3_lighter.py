"""G3b — Lighter paths for forecast and positions.

Measures the alternatives to building a full list of AstrologicalSubjectModel:

1. Unchunked 365d@1h forecast (baseline, already in G3).
2. Chunked 365d@1h forecast (30-day windows) + boundary merge.
3. ``get_ephemeris_data()`` dicts (memory/time; cannot feed TransitsTimeRangeFactory).
4. ``iter_ephemeris_data()`` streaming (memory/time; positions path).
5. Streaming positions extraction (30d@24h).

Run each measurement in a subprocess so RSS is isolated.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from common import FORECAST_START, NATAL, TRANSIT_POINTS, make_natal, rss_mb, write_result


def _ephemeris(start: datetime, end: datetime, step_type: str = "hours", step: int = 1, max_hours: int | None = None):
    from kerykeion import EphemerisDataFactory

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


def _events_for(natal, start: datetime, end: datetime, max_hours: int | None = None):
    from kerykeion import TransitsTimeRangeFactory
    from kerykeion.settings.config_constants import PREDICTIVE_ACTIVE_ASPECTS

    ef = _ephemeris(start, end, "hours", 1, max_hours=max_hours)
    points = ef.get_ephemeris_data_as_astrological_subjects()
    tr = TransitsTimeRangeFactory(
        natal_chart=natal,
        ephemeris_data_points=points,
        active_points=TRANSIT_POINTS,
        active_aspects=PREDICTIVE_ACTIVE_ASPECTS,
    )
    return tr.get_transit_events(refine_exact_moments=True).events


def merge_chunk_events(events, step_seconds: int = 3600):
    """Merge events split at chunk boundaries.

    Two events with the same (p1, p2, aspect) are merged when one side is
    truncated (applying_start or separating_end is None) and the gap between
    their exact moments is within the orb window (approximated by 2 * 3° /
    |orb_rate|, capped at 10 days).
    """
    groups: dict[tuple[str, str, str], list] = defaultdict(list)
    for e in events:
        groups[(e.p1_name, e.p2_name, e.aspect)].append(e)

    merged = []
    for evs in groups.values():
        evs.sort(key=lambda e: e.exact_moment)
        cur = evs[0]
        for nxt in evs[1:]:
            cur_exact = datetime.fromisoformat(cur.exact_moment)
            nxt_exact = datetime.fromisoformat(nxt.exact_moment)
            gap = abs((nxt_exact - cur_exact).total_seconds())
            rate = abs(cur.orb_rate or nxt.orb_rate or 0.0)
            window = min(10 * 86400, (6.0 / rate) * 86400) if rate > 0 else 10 * 86400
            truncated = cur.separating_end is None or nxt.applying_start is None
            if truncated and gap <= window:
                # Keep the earlier exact moment unless the next is closer to exact.
                if nxt.min_orb < cur.min_orb:
                    cur = nxt
                continue
            merged.append(cur)
            cur = nxt
        merged.append(cur)
    return merged


def scenario(name: str) -> dict:
    if name == "unchunked_365d":
        natal = make_natal("P")
        start = FORECAST_START
        end = start + timedelta(days=365)
        t0 = time.perf_counter()
        events = _events_for(natal, start, end, max_hours=9000)
        return {
            "scenario": name,
            "events": len(events),
            "time_s": round(time.perf_counter() - t0, 3),
            "rss_mb": round(rss_mb(), 1),
        }

    if name == "chunked_365d":
        natal = make_natal("P")
        start = FORECAST_START
        events = []
        t0 = time.perf_counter()
        for offset in range(0, 365, 30):
            days = min(30, 365 - offset)
            s = start + timedelta(days=offset)
            events.extend(_events_for(natal, s, s + timedelta(days=days)))
        raw = len(events)
        merged = merge_chunk_events(events)
        return {
            "scenario": name,
            "raw_events": raw,
            "merged_events": len(merged),
            "time_s": round(time.perf_counter() - t0, 3),
            "rss_mb": round(rss_mb(), 1),
        }

    if name == "dicts_365d":
        start = FORECAST_START
        end = start + timedelta(days=365)
        t0 = time.perf_counter()
        data = _ephemeris(start, end, "hours", 1, max_hours=9000).get_ephemeris_data()
        return {
            "scenario": name,
            "samples": len(data),
            "time_s": round(time.perf_counter() - t0, 3),
            "rss_mb": round(rss_mb(), 1),
        }

    if name == "stream_365d":
        start = FORECAST_START
        end = start + timedelta(days=365)
        t0 = time.perf_counter()
        count = sum(1 for _ in _ephemeris(start, end, "hours", 1, max_hours=9000).iter_ephemeris_data())
        return {
            "scenario": name,
            "samples": count,
            "time_s": round(time.perf_counter() - t0, 3),
            "rss_mb": round(rss_mb(), 1),
        }

    if name == "stream_positions_30d":
        start = FORECAST_START
        end = start + timedelta(days=30)
        t0 = time.perf_counter()
        bodies = {p: {"t": [], "lon": [], "speed": []} for p in TRANSIT_POINTS}
        for sample in _ephemeris(start, end, "days", 1).iter_ephemeris_data():
            ts = int(datetime.fromisoformat(sample["date"]).timestamp())
            for pt in sample["planets"]:
                b = bodies.get(pt.name)
                if b is not None:
                    b["t"].append(ts)
                    b["lon"].append(round(pt.abs_pos, 4))
                    b["speed"].append(round(pt.speed, 4) if pt.speed is not None else None)
        return {
            "scenario": name,
            "samples": len(bodies["Sun"]["t"]),
            "time_s": round(time.perf_counter() - t0, 3),
            "rss_mb": round(rss_mb(), 1),
        }

    raise SystemExit(f"unknown scenario: {name}")


SCENARIOS = [
    "unchunked_365d",
    "chunked_365d",
    "dicts_365d",
    "stream_365d",
    "stream_positions_30d",
]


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

    payload = {"scenarios": results}
    write_result("g3_lighter", payload)
    for r in results:
        print(r)
    return payload


if __name__ == "__main__":
    main()
