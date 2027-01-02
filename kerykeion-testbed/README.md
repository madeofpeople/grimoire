# Kerykeion Testbed

Isolated Go/No-Go testbed for the Kerykeion swap (`../.notes/KERYKEION_SWAP_SPEC.md`).
It installs Kerykeion in its own Python 3.12 venv and never imports the Astro app.

## Setup

```sh
cd kerykeion-testbed
/opt/homebrew/bin/python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

## Run

```sh
.venv/bin/python run_all.py
```

Or one gate at a time:

```sh
.venv/bin/python g1_api.py
.venv/bin/python g2_natal.py
.venv/bin/python g3_forecast.py
.venv/bin/python g3_lighter.py
.venv/bin/python g4_edges.py
```

Results are written to `results/*.json` (gitignored).

## Gates

| Gate | Script | What it checks |
|---|---|---|
| G1 | `g1_api.py` | Every symbol, signature, constant and model field the spec references |
| G2 | `g2_natal.py` | Natal subject, aspects, dual-chart aspects, house systems, moon phase, sect; optional Starluck comparison |
| G3 | `g3_forecast.py` | Natal latency, 30d/365d forecasts, mundane, positions, stations, cold start, RSS |
| G3b | `g3_lighter.py` | Chunked forecast, dict vs streaming paths, streaming positions |
| G4 | `g4_edges.py` | 1-day non-perfecting events, transiting angles, 36-month trail, orb narrowing, concurrency, phenomena |

## Notes

- `g2_natal.py` compares against Starluck at `http://127.0.0.1:8003` if it is
  running; otherwise it skips the comparison.
- `g3_forecast.py` runs each scenario in a subprocess so RSS is isolated.
- The 365-day hourly forecast needs `max_hours=9000` because
  `EphemerisDataFactory` counts inclusive endpoints (8761 > 8760).
