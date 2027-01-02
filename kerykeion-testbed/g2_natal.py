"""G2 — Natal parity and biwheel aspect path.

Verifies:
- natal subject with the spec's active points and all three house systems
- single_chart_aspects with default orbs + Sun/Moon adjustment
- dual_chart_aspects (natal vs observation) for the biwheel/transit wheel
- ChartDataFactory.create_natal_chart_data
- point house representation, moon phase, sect, location
- optional comparison against a running Starluck instance
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request

from kerykeion import AspectsFactory, ChartDataFactory
from kerykeion.settings.config_constants import (
    DEFAULT_ACTIVE_ASPECTS,
    DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS,
)

from common import ACTIVE_POINTS, HOUSE_SYSTEMS, NATAL, make_natal, write_result

STARLUCK_URL = "http://127.0.0.1:8003/api/v1/natal"


def starluck_natal() -> dict | None:
    body = {
        "datetime_local": "1990-01-01T12:00:00",
        "timezone": NATAL["tz_str"],
        "location": {"lat": NATAL["lat"], "lon": NATAL["lng"]},
        "house_system": "PLACIDUS",
    }
    req = urllib.request.Request(
        STARLUCK_URL,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return json.loads(resp.read())
    except (urllib.error.URLError, TimeoutError, OSError):
        return None


def main() -> dict:
    result: dict = {"house_systems": {}, "aspects": {}, "dual": {}, "starluck": None}

    # --- House systems ------------------------------------------------------
    for name, ident in HOUSE_SYSTEMS.items():
        subject = make_natal(ident)
        cusps = [getattr(subject, h.lower()).abs_pos for h in subject.houses_names_list]
        result["house_systems"][name] = {
            "identifier": ident,
            "asc": round(subject.ascendant.abs_pos, 4),
            "mc": round(subject.medium_coeli.abs_pos, 4),
            "cusps": [round(c, 4) for c in cusps],
            "first_cusp_equals_asc": abs(cusps[0] - subject.ascendant.abs_pos) < 1e-6,
        }

    # --- Natal aspects ------------------------------------------------------
    subject = make_natal("P")
    aspects = AspectsFactory.single_chart_aspects(
        subject,
        active_points=ACTIVE_POINTS,
        active_aspects=DEFAULT_ACTIVE_ASPECTS,
        point_orb_adjustments=DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS,
    )
    aspect_rows = [
        {
            "p1": a.p1_name,
            "p2": a.p2_name,
            "aspect": a.aspect,
            "orbit": round(a.orbit, 4),
            "movement": a.aspect_movement,
        }
        for a in aspects.aspects
    ]
    result["aspects"] = {
        "count": len(aspect_rows),
        "names": sorted({a["aspect"] for a in aspect_rows}),
        "rows": aspect_rows,
    }

    # --- Points / house representation --------------------------------------
    result["points"] = {
        "sun_house": subject.sun.house,
        "sun_house_type": type(subject.sun.house).__name__,
        "sun_retrograde": subject.sun.retrograde,
        "sun_speed": subject.sun.speed,
        "chiron": {
            "abs_pos": round(subject.chiron.abs_pos, 4),
            "retrograde": subject.chiron.retrograde,
            "motion_state": subject.chiron.motion_state,
        },
        "true_north_node": {
            "abs_pos": round(subject.true_north_lunar_node.abs_pos, 4),
            "retrograde": subject.true_north_lunar_node.retrograde,
            "speed": subject.true_north_lunar_node.speed,
            "motion_state": subject.true_north_lunar_node.motion_state,
        },
        "pars_fortunae": {
            "abs_pos": round(subject.pars_fortunae.abs_pos, 4),
            "house": subject.pars_fortunae.house,
        },
    }

    # --- Moon phase / sect / location ---------------------------------------
    result["moon_phase"] = {
        "name": subject.lunar_phase.moon_phase_name,
        "angle": round(subject.lunar_phase.degrees_between_s_m, 4),
    }
    result["sect"] = "DAY" if subject.is_diurnal else "NIGHT"
    result["location"] = {"tz": subject.tz_str, "lat": subject.lat, "lon": subject.lng}

    # --- ChartDataFactory ---------------------------------------------------
    try:
        chart_data = ChartDataFactory.create_natal_chart_data(
            subject,
            active_points=ACTIVE_POINTS,
            active_aspects=DEFAULT_ACTIVE_ASPECTS,
            point_orb_adjustments=DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS,
        )
        result["chart_data"] = {
            "type": type(chart_data).__name__,
            "aspects": len(chart_data.aspects),
        }
    except Exception as exc:  # pragma: no cover
        result["chart_data"] = {"error": str(exc)}

    # --- Dual-chart aspects (biwheel / transit wheel) -----------------------
    outer = make_natal("P")
    # Move the observation instant so the dual chart has something to compare.
    from kerykeion import AstrologicalSubjectFactory

    outer = AstrologicalSubjectFactory.from_iso_utc_time(
        name="Observation",
        iso_utc_time="2026-01-01T17:00:00",
        lat=NATAL["lat"],
        lng=NATAL["lng"],
        tz_str=NATAL["tz_str"],
        houses_system_identifier="P",
        active_points=ACTIVE_POINTS,
        online=False,
    )
    dual = AspectsFactory.dual_chart_aspects(
        subject,
        outer,
        active_points=ACTIVE_POINTS,
        active_aspects=DEFAULT_ACTIVE_ASPECTS,
        first_subject_is_fixed=True,
        second_subject_is_fixed=False,
    )
    result["dual"] = {
        "count": len(dual.aspects),
        "sample": [
            {
                "p1": a.p1_name,
                "p2": a.p2_name,
                "aspect": a.aspect,
                "orbit": round(a.orbit, 4),
                "movement": a.aspect_movement,
            }
            for a in dual.aspects[:10]
        ],
    }

    # --- Optional Starluck comparison ---------------------------------------
    sl = starluck_natal()
    if sl is not None:
        sl_aspects = sl.get("aspects", [])
        result["starluck"] = {
            "planet_count": len(sl.get("planets", {})),
            "aspect_count": len(sl_aspects),
            "aspect_names": sorted({a.get("aspect") for a in sl_aspects}),
            "sect": sl.get("sect"),
            "moon_phase": sl.get("moon_phase"),
            "sun_lon": sl.get("planets", {}).get("Sun", {}).get("lon"),
        }

    write_result("g2_natal", result)

    print("House systems:")
    for name, data in result["house_systems"].items():
        print(f"  {name}: ASC={data['asc']} MC={data['mc']} first_cusp==ASC={data['first_cusp_equals_asc']}")
    print(f"Natal aspects: {result['aspects']['count']} ({', '.join(result['aspects']['names'])})")
    print(f"Dual aspects: {result['dual']['count']}")
    print(f"Moon phase: {result['moon_phase']}  sect: {result['sect']}")
    print(f"Sun house: {result['points']['sun_house']} ({result['points']['sun_house_type']})")
    if result["starluck"]:
        print(f"Starluck: {result['starluck']['aspect_count']} aspects, sect={result['starluck']['sect']}")
    else:
        print("Starluck: not reachable (comparison skipped)")
    return result


if __name__ == "__main__":
    main()
