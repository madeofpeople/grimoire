"""G5 — Current provider (Starluck) benchmark for comparison.

Runs the same scenarios as G3 against the running Starluck service over HTTP
(localhost, keep-alive). Starluck is the current provider; Kerykeion numbers
are in-process from G3/G3b.

Run with Starluck up at 127.0.0.1:8003.
"""

from __future__ import annotations

import http.client
import json
import statistics
import time

from common import write_result

HOST = "127.0.0.1"
PORT = 8003


class Client:
    def __init__(self) -> None:
        self.conn = http.client.HTTPConnection(HOST, PORT, timeout=600)

    def post(self, path: str, body: dict) -> tuple[int, float, int, object]:
        payload = json.dumps(body)
        t0 = time.perf_counter()
        self.conn.request("POST", path, payload, {"Content-Type": "application/json"})
        resp = self.conn.getresponse()
        raw = resp.read()
        dt = time.perf_counter() - t0
        return resp.status, dt, len(raw), json.loads(raw)


def bench(fn, repeats: int = 3) -> dict:
    times = []
    result = None
    for _ in range(repeats):
        result = fn()
        times.append(result[1])
    ordered = sorted(times)
    p95 = ordered[min(len(ordered) - 1, int(round(0.95 * (len(ordered) - 1))))]
    return {
        "median_s": round(statistics.median(times), 4),
        "p95_s": round(p95, 4),
        "min_s": round(min(times), 4),
        "max_s": round(max(times), 4),
        "repeats": repeats,
        "last": result,
    }


def main() -> dict:
    client = Client()

    natal_body = {
        "datetime_local": "1990-01-01T12:00:00",
        "timezone": "America/New_York",
        "location": {"lat": 40.7128, "lon": -74.006},
        "house_system": "PLACIDUS",
    }
    status, _, _, natal = client.post("/api/v1/natal", natal_body)
    assert status == 200, status

    results = {}

    # Natal
    def run_natal():
        return client.post("/api/v1/natal", natal_body)

    results["natal"] = bench(run_natal, repeats=5)

    # Forecast 30d @ 1h
    fc30 = {
        "natal_chart": natal,
        "start_date": "2026-01-01T00:00:00",
        "timezone": "America/New_York",
        "days": 30,
        "step_hours": 1,
        "targets": "natal",
    }

    def run_fc30():
        return client.post("/api/v1/forecast", fc30)

    results["forecast_30d_1h"] = bench(run_fc30, repeats=2)

    # Forecast 365d @ 1h
    fc365 = dict(fc30, days=365)

    def run_fc365():
        return client.post("/api/v1/forecast", fc365)

    results["forecast_365d_1h"] = bench(run_fc365, repeats=1)

    # Mundane 30d
    mundane = {
        "start_date": "2026-01-01T00:00:00",
        "timezone": "America/New_York",
        "days": 30,
        "step_hours": 1,
        "targets": "transiting",
    }

    def run_mundane():
        return client.post("/api/v1/forecast", mundane)

    results["mundane_30d"] = bench(run_mundane, repeats=2)

    # Positions 30d @ 24h
    pos = {
        "start_date": "2026-01-01T00:00:00",
        "timezone": "America/New_York",
        "days": 30,
        "step_hours": 24,
    }

    def run_pos():
        return client.post("/api/v1/positions", pos)

    results["positions_30d_24h"] = bench(run_pos, repeats=2)

    # Stations 365d @ 6h
    sta = {
        "start_date": "2026-01-01T00:00:00",
        "timezone": "America/New_York",
        "days": 365,
        "step_hours": 6,
    }

    def run_sta():
        return client.post("/api/v1/stations", sta)

    results["stations_365d_6h"] = bench(run_sta, repeats=2)

    # Summarize counts
    summary = {}
    for name, r in results.items():
        status, dt, size, body = r["last"]
        count = None
        if isinstance(body, dict):
            if "transits" in body:
                count = len(body["transits"])
            elif "stations" in body:
                count = len(body["stations"])
            elif "bodies" in body:
                count = len(next(iter(body["bodies"].values()))["t"]) if body["bodies"] else 0
            elif "aspects" in body:
                count = len(body["aspects"])
        elif isinstance(body, list):
            count = len(body)
        summary[name] = {
            "median_s": r["median_s"],
            "p95_s": r["p95_s"],
            "status": status,
            "response_bytes": size,
            "count": count,
        }

    payload = {"provider": "starluck", "summary": summary, "raw": results}
    write_result("g5_starluck", payload)

    print("Starluck (HTTP localhost):")
    for name, s in summary.items():
        print(f"  {name}: median={s['median_s']}s p95={s['p95_s']}s bytes={s['response_bytes']} count={s['count']}")
    return payload


if __name__ == "__main__":
    main()
