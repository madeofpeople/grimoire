"""Kerykeion engine calls and response shaping.

The sidecar returns Kerykeion-native data: canonical point names, Kerykeion
aspect names, and Kerykeion field names. The app adapts to this vocabulary.
"""

from __future__ import annotations

import bisect
from collections import defaultdict
from datetime import datetime, timedelta, timezone as dt_timezone
from zoneinfo import ZoneInfo

from kerykeion import (
    AspectsFactory,
    AstrologicalSubjectFactory,
    EphemerisDataFactory,
    MundaneAspectFactory,
    PlanetaryPhenomenaFactory,
    RetrogradeStationFactory,
    TransitsTimeRangeFactory,
)
from kerykeion.settings.config_constants import (
    ALL_ACTIVE_ASPECTS,
    DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS,
)

from .models import (
    AspectModel,
    BodySeries,
    DualRequest,
    DualResponse,
    ForecastRequest,
    ForecastResponse,
    LunarPhaseModel,
    MoonPhaseDay,
    MoonPhasesRequest,
    MoonPhasesResponse,
    MundaneRequest,
    MundaneResponse,
    NatalRequest,
    NatalResponse,
    PointModel,
    PositionsRequest,
    PositionsResponse,
    StationEvent,
    StationsRequest,
    StationsResponse,
    SubjectModel,
    TransitEventModel,
)

# Canonical Kerykeion point names. The app sends the same list.
DEFAULT_ACTIVE_POINTS = [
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

# Forecast excludes angles: they are location-dependent and change every sample,
# and Starluck's forecast excludes natal angles too.
TRANSIT_POINTS = [p for p in DEFAULT_ACTIVE_POINTS if p not in ANGLES]

# MundaneAspectFactory supports a narrower point set than the natal chart.
MUNDANE_POINTS = [p for p in TRANSIT_POINTS if p not in {"Pars_Fortunae", "True_South_Lunar_Node"}]

# Forecast aspect set: 3° major, 2° minor (11 types).
FORECAST_ASPECTS = [
    {"name": "conjunction", "orb": 3},
    {"name": "opposition", "orb": 3},
    {"name": "trine", "orb": 3},
    {"name": "square", "orb": 3},
    {"name": "sextile", "orb": 3},
    {"name": "quintile", "orb": 2},
    {"name": "semi-sextile", "orb": 2},
    {"name": "semi-square", "orb": 2},
    {"name": "sesquiquadrate", "orb": 2},
    {"name": "biquintile", "orb": 2},
    {"name": "quincunx", "orb": 2},
]

CHUNK_DAYS = 30


def _point(point) -> PointModel:
    return PointModel(
        abs_pos=point.abs_pos,
        retrograde=point.retrograde,
        speed=point.speed,
        house=point.house,
        sign=point.sign,
        position=point.position,
        motion_state=point.motion_state,
        declination=point.declination,
    )


def _subject(req: NatalRequest, active_points: list[str] | None = None):
    return AstrologicalSubjectFactory.from_iso_utc_time(
        name=req.name,
        iso_utc_time=req.iso_utc_time,
        lat=req.lat,
        lng=req.lng,
        tz_str=req.tz_str,
        houses_system_identifier=req.houses_system_identifier,
        active_points=active_points or DEFAULT_ACTIVE_POINTS,
        online=False,
    )


def compute_natal(req: NatalRequest) -> NatalResponse:
    active_points = req.active_points or DEFAULT_ACTIVE_POINTS
    subject = _subject(req, active_points)
    aspects = AspectsFactory.single_chart_aspects(
        subject,
        active_points=active_points,
        active_aspects=ALL_ACTIVE_ASPECTS,
        point_orb_adjustments=DEFAULT_NATAL_POINT_ORB_ADJUSTMENTS,
    )

    points: dict[str, PointModel] = {}
    for name in active_points:
        point = getattr(subject, name.lower(), None)
        if point is not None:
            points[name] = _point(point)

    houses = [getattr(subject, name.lower()).abs_pos for name in subject.houses_names_list]
    lunar = subject.lunar_phase

    return NatalResponse(
        subject=SubjectModel(
            name=subject.name,
            iso_formatted_utc_datetime=subject.iso_formatted_utc_datetime,
            iso_formatted_local_datetime=subject.iso_formatted_local_datetime,
            tz_str=subject.tz_str,
            lat=subject.lat,
            lng=subject.lng,
            houses_system_identifier=subject.houses_system_identifier,
            is_diurnal=subject.is_diurnal,
            lunar_phase=LunarPhaseModel(
                moon_phase_name=lunar.moon_phase_name,
                degrees_between_s_m=lunar.degrees_between_s_m,
            )
            if lunar
            else None,
            points=points,
            houses=houses,
        ),
        aspects=[
            AspectModel(
                p1_name=a.p1_name,
                p2_name=a.p2_name,
                aspect=a.aspect,
                orbit=a.orbit,
                aspect_movement=a.aspect_movement,
                aspect_degrees=a.aspect_degrees,
                diff=a.diff,
            )
            for a in aspects.aspects
        ],
    )


def compute_dual(req: DualRequest) -> DualResponse:
    natal = _subject(req.natal)
    outer = _subject(req.outer)
    dual = AspectsFactory.dual_chart_aspects(
        natal,
        outer,
        active_points=TRANSIT_POINTS,
        active_aspects=FORECAST_ASPECTS,
        first_subject_is_fixed=True,
        second_subject_is_fixed=False,
    )
    return DualResponse(
        aspects=[
            AspectModel(
                p1_name=a.p1_name,
                p2_name=a.p2_name,
                aspect=a.aspect,
                orbit=a.orbit,
                aspect_movement=a.aspect_movement,
                aspect_degrees=a.aspect_degrees,
                diff=a.diff,
            )
            for a in dual.aspects
        ]
    )


def _parse_start(start: str, tz_name: str) -> datetime:
    if len(start) == 10 and start[4] == "-" and start[7] == "-":
        year, month, day = map(int, start.split("-"))
        return datetime(year, month, day, tzinfo=ZoneInfo(tz_name)).astimezone(dt_timezone.utc)
    dt = datetime.fromisoformat(start.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=dt_timezone.utc)
    return dt.astimezone(dt_timezone.utc)



def _enrich(events, natal, points, window_start: datetime) -> list[TransitEventModel]:
    samples = sorted(
        ((datetime.fromisoformat(p.iso_formatted_utc_datetime).timestamp(), p) for p in points),
        key=lambda item: item[0],
    )
    sample_ts = [item[0] for item in samples]
    phenomena_cache: dict[str, dict[str, str]] = {}

    def nearest(iso: str):
        ts = datetime.fromisoformat(iso).timestamp()
        idx = bisect.bisect_left(sample_ts, ts)
        if idx == 0:
            return samples[0][1]
        if idx >= len(samples):
            return samples[-1][1]
        before, after = samples[idx - 1], samples[idx]
        return before[1] if abs(ts - before[0]) <= abs(after[0] - ts) else after[1]

    def phenomena(subject) -> dict[str, str]:
        key = subject.iso_formatted_utc_datetime
        if key not in phenomena_cache:
            ph = PlanetaryPhenomenaFactory.from_subject(subject)
            phenomena_cache[key] = {p.name: p.solar_phase for p in ph.phenomena}
        return phenomena_cache[key]

    out: list[TransitEventModel] = []
    for e in events:
        exact = datetime.fromisoformat(e.exact_moment)
        clamped = exact <= window_start or (e.applying_start is None and e.separating_end is None)
        sample = nearest(e.exact_moment)
        transit_point = getattr(sample, e.p1_name.lower(), None)
        natal_point = getattr(natal, e.p2_name.lower(), None)
        phases = phenomena(sample)
        out.append(
            TransitEventModel(
                p1_name=e.p1_name,
                p2_name=e.p2_name,
                aspect=e.aspect,
                applying_start=e.applying_start,
                exact_moment=e.exact_moment,
                separating_end=e.separating_end,
                min_orb=e.min_orb,
                orb_rate=e.orb_rate,
                is_retrograde=bool(transit_point.retrograde) if transit_point else False,
                natal_retrograde=bool(natal_point.retrograde) if natal_point else False,
                is_combust=phases.get(e.p1_name) in {"combust", "cazimi"},
                natal_house=natal_point.house if natal_point else None,
                speed=transit_point.speed if transit_point else None,
                clamped=clamped,
            )
        )
    return out


def _merge_events(events: list[TransitEventModel]) -> list[TransitEventModel]:
    groups: dict[tuple[str, str, str], list[TransitEventModel]] = defaultdict(list)
    for e in events:
        groups[(e.p1_name, e.p2_name, e.aspect)].append(e)

    merged: list[TransitEventModel] = []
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
                peak = nxt if nxt.min_orb < cur.min_orb else cur
                cur = TransitEventModel(
                    p1_name=cur.p1_name,
                    p2_name=cur.p2_name,
                    aspect=cur.aspect,
                    applying_start=cur.applying_start or nxt.applying_start,
                    exact_moment=peak.exact_moment,
                    separating_end=nxt.separating_end or cur.separating_end,
                    min_orb=min(cur.min_orb, nxt.min_orb),
                    orb_rate=peak.orb_rate,
                    is_retrograde=peak.is_retrograde,
                    natal_retrograde=peak.natal_retrograde,
                    is_combust=peak.is_combust,
                    natal_house=peak.natal_house,
                    speed=peak.speed,
                    clamped=peak.clamped,
                )
                continue
            merged.append(cur)
            cur = nxt
        merged.append(cur)
    return merged


def _forecast_chunk(natal, req: ForecastRequest, start: datetime, end: datetime) -> list[TransitEventModel]:
    ef = EphemerisDataFactory(
        start_datetime=start,
        end_datetime=end,
        step_type="hours",
        step=req.step_hours,
        lat=req.natal.lat,
        lng=req.natal.lng,
        tz_str=req.natal.tz_str,
        houses_system_identifier=req.natal.houses_system_identifier,
        active_points=TRANSIT_POINTS,
    )
    points = ef.get_ephemeris_data_as_astrological_subjects()
    tr = TransitsTimeRangeFactory(
        natal_chart=natal,
        ephemeris_data_points=points,
        active_points=TRANSIT_POINTS,
        active_aspects=FORECAST_ASPECTS,
    )
    raw = tr.get_transit_events(refine_exact_moments=True).events
    return _enrich(raw, natal, points, start)


def compute_forecast(req: ForecastRequest) -> ForecastResponse:
    natal = _subject(req.natal)
    start = _parse_start(req.start, req.timezone)
    end = start + timedelta(days=req.days)
    events: list[TransitEventModel] = []
    chunk_start = start
    while chunk_start < end:
        chunk_end = min(chunk_start + timedelta(days=CHUNK_DAYS), end)
        events.extend(_forecast_chunk(natal, req, chunk_start, chunk_end))
        chunk_start = chunk_end
    return ForecastResponse(events=_merge_events(events))


def compute_mundane(req: MundaneRequest) -> MundaneResponse:
    start = _parse_start(req.start, req.timezone)
    end = start + timedelta(days=req.days)
    res = MundaneAspectFactory.from_iso_range(
        start.isoformat(),
        end.isoformat(),
        points=MUNDANE_POINTS,
        aspects=[a["name"] for a in FORECAST_ASPECTS],
    )
    events = [
        TransitEventModel(
            p1_name=a.point_a,
            p2_name=a.point_b,
            aspect=a.aspect,
            applying_start=None,
            exact_moment=a.iso_utc,
            separating_end=None,
            min_orb=0.0,
            orb_rate=None,
            is_retrograde=a.point_a_retrograde,
            natal_retrograde=a.point_b_retrograde,
            is_combust=False,
            natal_house=None,
            speed=None,
        )
        for a in res.aspects
    ]
    return MundaneResponse(events=events)


def compute_moon_phases(req: MoonPhasesRequest) -> MoonPhasesResponse:
    start = _parse_start(req.start, req.timezone)
    end = start + timedelta(days=req.days)
    ef = EphemerisDataFactory(
        start_datetime=start,
        end_datetime=end,
        step_type="days",
        step=1,
        lat=0.0,
        lng=0.0,
        tz_str=req.timezone,
        houses_system_identifier="A",
        active_points=["Sun", "Moon"],
        max_days=max(730, req.days + 2),
    )
    phases = []
    for subject in ef.get_ephemeris_data_as_astrological_subjects():
        lunar = subject.lunar_phase
        if lunar is None:
            continue
        phases.append(
            MoonPhaseDay(
                date=subject.iso_formatted_local_datetime[:10],
                name=lunar.moon_phase_name,
                emoji=lunar.moon_emoji,
                major_phase=lunar.major_phase,
                stage=lunar.stage,
            )
        )
    return MoonPhasesResponse(phases=phases)


def compute_positions(req: PositionsRequest) -> PositionsResponse:
    start = _parse_start(req.start, req.timezone)
    end = start + timedelta(days=req.days)
    bodies = req.bodies or TRANSIT_POINTS
    ef = EphemerisDataFactory(
        start_datetime=start,
        end_datetime=end,
        step_type="hours",
        step=req.step_hours,
        lat=0.0,
        lng=0.0,
        tz_str=req.timezone,
        houses_system_identifier="A",
        active_points=bodies,
        max_hours=max(8760, req.days * 24 + 24),
    )
    series: dict[str, dict[str, list]] = {name: {"t": [], "lon": [], "speed": []} for name in bodies}
    for sample in ef.iter_ephemeris_data():
        ts = int(datetime.fromisoformat(sample["date"]).timestamp())
        for point in sample["planets"]:
            bucket = series.get(point.name)
            if bucket is None:
                continue
            bucket["t"].append(ts)
            bucket["lon"].append(round(point.abs_pos, 4))
            bucket["speed"].append(round(point.speed, 4) if point.speed is not None else 0.0)
    return PositionsResponse(
        start_utc=start.isoformat(),
        end_utc=end.isoformat(),
        step_hours=req.step_hours,
        bodies={name: BodySeries(**bucket) for name, bucket in series.items() if bucket["t"]},
    )


STATION_POINTS = {"Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto", "Chiron"}


def compute_stations(req: StationsRequest) -> StationsResponse:
    start = _parse_start(req.start, req.timezone)
    end = start + timedelta(days=req.days)
    planets = None
    if req.bodies is not None:
        planets = [body for body in req.bodies if body in STATION_POINTS]
        if not planets:
            return StationsResponse(start_utc=start.isoformat(), end_utc=end.isoformat(), stations=[])
    res = RetrogradeStationFactory.from_iso_range(
        start.isoformat(),
        end.isoformat(),
        planets=planets,
    )
    stations = [
        StationEvent(
            body=s.planet,
            when_utc=s.iso_utc,
            lon=s.ecliptic_longitude,
            station="retrograde" if s.station_type == "SR" else "direct",
            speed=0.0,
        )
        for s in res.stations
    ]
    return StationsResponse(
        start_utc=start.isoformat(),
        end_utc=end.isoformat(),
        stations=stations,
    )
