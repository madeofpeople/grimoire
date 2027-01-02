"""Request and response models for the Kerykeion sidecar."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class NatalRequest(BaseModel):
    name: str = "Chart"
    iso_utc_time: str
    lat: float
    lng: float
    tz_str: str
    houses_system_identifier: Literal["A", "P", "W"] = "A"
    active_points: list[str] | None = None


class PointModel(BaseModel):
    abs_pos: float
    retrograde: bool | None
    speed: float | None
    house: str | None
    sign: str
    position: float
    motion_state: str | None
    declination: float | None


class LunarPhaseModel(BaseModel):
    moon_phase_name: str
    degrees_between_s_m: float


class SubjectModel(BaseModel):
    name: str
    iso_formatted_utc_datetime: str
    iso_formatted_local_datetime: str
    tz_str: str
    lat: float
    lng: float
    houses_system_identifier: str
    is_diurnal: bool
    lunar_phase: LunarPhaseModel | None
    points: dict[str, PointModel]
    houses: list[float]


class AspectModel(BaseModel):
    p1_name: str
    p2_name: str
    aspect: str
    orbit: float
    aspect_movement: str
    aspect_degrees: int
    diff: float


class PatternModel(BaseModel):
    type: str
    points: list[str]
    apex: str | None = None
    house: str | None = None


class NatalResponse(BaseModel):
    subject: SubjectModel
    aspects: list[AspectModel]
    patterns: list[PatternModel] = []


class DualRequest(BaseModel):
    natal: NatalRequest
    outer: NatalRequest


class DualResponse(BaseModel):
    aspects: list[AspectModel]


class ForecastRequest(BaseModel):
    natal: NatalRequest
    start: str
    days: int = 30
    step_hours: int = 1
    timezone: str = "UTC"


class TransitEventModel(BaseModel):
    p1_name: str
    p2_name: str
    aspect: str
    applying_start: str | None
    exact_moment: str
    separating_end: str | None
    min_orb: float
    orb_rate: float | None
    is_retrograde: bool
    natal_retrograde: bool
    is_combust: bool
    natal_house: str | None
    speed: float | None
    clamped: bool = False


class ForecastResponse(BaseModel):
    events: list[TransitEventModel]


class MundaneRequest(BaseModel):
    start: str
    days: int = 30
    timezone: str = "UTC"


class MundaneResponse(BaseModel):
    events: list[TransitEventModel]


class PositionsRequest(BaseModel):
    start: str
    timezone: str = "UTC"
    days: int = 30
    step_hours: int = 24
    bodies: list[str] | None = None


class BodySeries(BaseModel):
    t: list[int]
    lon: list[float]
    speed: list[float]


class PositionsResponse(BaseModel):
    start_utc: str
    end_utc: str
    step_hours: int
    bodies: dict[str, BodySeries]


class StationsRequest(BaseModel):
    start: str
    timezone: str = "UTC"
    days: int = 365
    bodies: list[str] | None = None


class StationEvent(BaseModel):
    body: str
    when_utc: str
    lon: float
    station: Literal["retrograde", "direct"]
    speed: float


class StationsResponse(BaseModel):
    start_utc: str
    end_utc: str
    stations: list[StationEvent]


class MoonPhasesRequest(BaseModel):
    start: str
    timezone: str = "UTC"
    days: int = 30


class MoonPhaseDay(BaseModel):
    date: str
    name: str
    emoji: str
    major_phase: str
    stage: str


class MoonPhasesResponse(BaseModel):
    phases: list[MoonPhaseDay]
