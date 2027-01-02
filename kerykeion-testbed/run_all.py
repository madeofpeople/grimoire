"""Run all gates (G1–G4) and print a summary.

Usage:
    .venv/bin/python run_all.py
"""

from __future__ import annotations

import json
from pathlib import Path

import g1_api
import g2_natal
import g3_forecast
import g3_lighter
import g4_edges

RESULTS = Path(__file__).parent / "results"


def main() -> None:
    print("=" * 60)
    print("G1 — API contract")
    print("=" * 60)
    g1_api.main()

    print("\n" + "=" * 60)
    print("G2 — Natal parity")
    print("=" * 60)
    g2_natal.main()

    print("\n" + "=" * 60)
    print("G3 — Forecast performance")
    print("=" * 60)
    g3_forecast.main()

    print("\n" + "=" * 60)
    print("G3b — Lighter paths")
    print("=" * 60)
    g3_lighter.main()

    print("\n" + "=" * 60)
    print("G4 — Edge cases")
    print("=" * 60)
    g4_edges.main()

    print("\nResults written to", RESULTS)


if __name__ == "__main__":
    main()
