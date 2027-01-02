"""G1 — API contract verification against Kerykeion 7.0.0.

Checks every symbol, signature, constant and model field the swap spec
references. Records PASS / DELTA / MISSING so the spec can be corrected before
any sidecar or frontend work starts.
"""

from __future__ import annotations

import inspect
import json

import kerykeion
from kerykeion import (
    AspectsFactory,
    AstrologicalSubjectFactory,
    ChartDataFactory,
    EphemerisDataFactory,
    MundaneAspectFactory,
    PlanetaryPhenomenaFactory,
    RetrogradeStationFactory,
    TransitsTimeRangeFactory,
)
from kerykeion.settings import config_constants as cc

from common import write_result


def has_attr(obj, name: str) -> bool:
    return hasattr(obj, name)


def sig(obj, name: str) -> str | None:
    fn = getattr(obj, name, None)
    if fn is None:
        return None
    try:
        return str(inspect.signature(fn))
    except (TypeError, ValueError):
        return "<no signature>"


def main() -> dict:
    checks: list[dict] = []

    def check(gate: str, item: str, ok: bool, detail: str = "") -> None:
        checks.append({"gate": gate, "item": item, "status": "PASS" if ok else "DELTA", "detail": detail})

    # --- Spec §Provider contract: sidecar endpoints -------------------------
    check("G1", "AstrologicalSubjectFactory.from_iso_utc_time", has_attr(AstrologicalSubjectFactory, "from_iso_utc_time"), sig(AstrologicalSubjectFactory, "from_iso_utc_time") or "")
    check("G1", "AspectsFactory.single_chart_aspects", has_attr(AspectsFactory, "single_chart_aspects"), sig(AspectsFactory, "single_chart_aspects") or "")
    check("G1", "AspectsFactory.dual_chart_aspects", has_attr(AspectsFactory, "dual_chart_aspects"), sig(AspectsFactory, "dual_chart_aspects") or "")
    check("G1", "EphemerisDataFactory.get_ephemeris_data", has_attr(EphemerisDataFactory, "get_ephemeris_data"), sig(EphemerisDataFactory, "get_ephemeris_data") or "")
    check("G1", "EphemerisDataFactory.get_ephemeris_data_as_astrological_subjects", has_attr(EphemerisDataFactory, "get_ephemeris_data_as_astrological_subjects"), sig(EphemerisDataFactory, "get_ephemeris_data_as_astrological_subjects") or "")
    check("G1", "TransitsTimeRangeFactory.get_transit_events", has_attr(TransitsTimeRangeFactory, "get_transit_events"), sig(TransitsTimeRangeFactory, "get_transit_events") or "")
    check("G1", "MundaneAspectFactory.from_iso_range", has_attr(MundaneAspectFactory, "from_iso_range"), sig(MundaneAspectFactory, "from_iso_range") or "")
    check("G1", "RetrogradeStationFactory.from_iso_range", has_attr(RetrogradeStationFactory, "from_iso_range"), sig(RetrogradeStationFactory, "from_iso_range") or "")
    check("G1", "PlanetaryPhenomenaFactory.from_subject", has_attr(PlanetaryPhenomenaFactory, "from_subject"), sig(PlanetaryPhenomenaFactory, "from_subject") or "")
    check("G1", "ChartDataFactory.create_natal_chart_data", has_attr(ChartDataFactory, "create_natal_chart_data"), sig(ChartDataFactory, "create_natal_chart_data") or "")

    # --- Spec §Backend / tiers: symbols that do NOT exist in 7.0.0 ----------
    check("G1", "download_leb2_for_tier (spec)", has_attr(kerykeion, "download_leb2_for_tier"), "not exported; 7.0.0 uses download_swisseph_data / python -m kerykeion.swisseph_setup")
    try:
        from kerykeion.swisseph_setup.download import download_swisseph_data  # noqa: F401

        check("G1", "download_swisseph_data", True, sig(__import__("kerykeion.swisseph_setup.download", fromlist=["download_swisseph_data"]), "download_swisseph_data") or "")
    except Exception as exc:  # pragma: no cover
        check("G1", "download_swisseph_data", False, str(exc))

    # --- Spec §Aspects and orbs: constants ----------------------------------
    check("G1", "PREDICTIVE_ACTIVE_ASPECTS", has_attr(cc, "PREDICTIVE_ACTIVE_ASPECTS"), json.dumps(cc.PREDICTIVE_ACTIVE_ASPECTS))
    check("G1", "DEFAULT_ACTIVE_ASPECTS", has_attr(cc, "DEFAULT_ACTIVE_ASPECTS"), json.dumps(cc.DEFAULT_ACTIVE_ASPECTS))
    check("G1", "ALL_ACTIVE_ASPECTS", has_attr(cc, "ALL_ACTIVE_ASPECTS"), json.dumps(cc.ALL_ACTIVE_ASPECTS))
    check("G1", "DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS", has_attr(cc, "DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS"), json.dumps(cc.DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS))
    check("G1", "DEFAULT_ACTIVE_POINTS", has_attr(cc, "DEFAULT_ACTIVE_POINTS"), json.dumps(cc.DEFAULT_ACTIVE_POINTS))

    # --- Spec §Houses: identifiers ------------------------------------------
    check("G1", "HOUSE_SYSTEM_EQUAL", getattr(cc, "HOUSE_SYSTEM_EQUAL", None) == "A", str(getattr(cc, "HOUSE_SYSTEM_EQUAL", None)))
    check("G1", "HOUSE_SYSTEM_PLACIDUS", getattr(cc, "HOUSE_SYSTEM_PLACIDUS", None) == "P", str(getattr(cc, "HOUSE_SYSTEM_PLACIDUS", None)))
    check("G1", "HOUSE_SYSTEM_WHOLE_SIGN", getattr(cc, "HOUSE_SYSTEM_WHOLE_SIGN", None) == "W", str(getattr(cc, "HOUSE_SYSTEM_WHOLE_SIGN", None)))

    # --- Spec §Points: model fields -----------------------------------------
    from kerykeion.schemas.models import KerykeionPointModel

    point_fields = set(KerykeionPointModel.model_fields)
    for field in ["abs_pos", "retrograde", "speed", "house", "sign", "position", "motion_state", "declination"]:
        check("G1", f"KerykeionPointModel.{field}", field in point_fields, str(KerykeionPointModel.model_fields.get(field).annotation) if field in point_fields else "missing")

    house_ann = str(KerykeionPointModel.model_fields["house"].annotation)
    check("G1", "KerykeionPointModel.house is string literal", "First_House" in house_ann, house_ann)

    # --- Spec §Forecast: event model ----------------------------------------
    from kerykeion.schemas.models import TransitEventModel

    event_fields = set(TransitEventModel.model_fields)
    for field in ["p1_name", "p2_name", "aspect", "applying_start", "exact_moment", "separating_end", "min_orb", "orb_rate"]:
        check("G1", f"TransitEventModel.{field}", field in event_fields, str(TransitEventModel.model_fields.get(field).annotation) if field in event_fields else "missing")

    # --- Spec §Positions/stations: model locations --------------------------
    check("G1", "StationModel in kerykeion.schemas.models", hasattr(__import__("kerykeion.schemas.models", fromlist=["StationModel"]), "StationModel"), "lives in kerykeion.retrograde_stations.factory")
    check("G1", "MundaneAspectModel in kerykeion.schemas.models", hasattr(__import__("kerykeion.schemas.models", fromlist=["MundaneAspectModel"]), "MundaneAspectModel"), "lives in kerykeion.mundane_aspects.factory")
    check("G1", "StationModel exported at top level", hasattr(kerykeion, "StationModel"), str(getattr(kerykeion, "StationModel", None)))
    check("G1", "MundaneAspectModel exported at top level", hasattr(kerykeion, "MundaneAspectModel"), str(getattr(kerykeion, "MundaneAspectModel", None)))

    # --- Spec §Backend: EphemerisDataFactory limits -------------------------
    init_sig = inspect.signature(EphemerisDataFactory.__init__)
    for param in ["max_days", "max_hours", "max_minutes"]:
        default = init_sig.parameters[param].default if param in init_sig.parameters else None
        check("G1", f"EphemerisDataFactory.{param}", param in init_sig.parameters, f"default={default}")

    # --- Spec §Backend: tier concept ----------------------------------------
    check("G1", "LIBEPHEMERIS_PRECISION / tier concept", False, "no tier/group API in kerykeion 7.0.0; libephemeris data is bundled")
    check("G1", "BACKEND_NAME", kerykeion.BACKEND_NAME == "libephemeris", kerykeion.BACKEND_NAME)

    # --- Summary ------------------------------------------------------------
    passed = sum(1 for c in checks if c["status"] == "PASS")
    deltas = [c for c in checks if c["status"] == "DELTA"]
    payload = {
        "kerykeion_version": kerykeion.__version__,
        "backend": kerykeion.BACKEND_NAME,
        "passed": passed,
        "deltas": len(deltas),
        "checks": checks,
    }
    write_result("g1_api", payload)

    print(f"Kerykeion {kerykeion.__version__} / {kerykeion.BACKEND_NAME}: {passed} PASS, {len(deltas)} DELTA")
    for c in deltas:
        print(f"  DELTA {c['item']}: {c['detail']}")
    return payload


if __name__ == "__main__":
    main()
