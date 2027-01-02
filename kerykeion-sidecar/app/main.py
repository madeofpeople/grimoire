"""Kerykeion sidecar: a thin FastAPI wrapper around the Kerykeion library."""

from __future__ import annotations

from fastapi import FastAPI

from .engine import compute_dual, compute_forecast, compute_moon_phases, compute_mundane, compute_natal, compute_positions, compute_stations
from .models import (
    DualRequest,
    DualResponse,
    ForecastRequest,
    MoonPhasesRequest,
    MoonPhasesResponse,
    ForecastResponse,
    MundaneRequest,
    MundaneResponse,
    NatalRequest,
    NatalResponse,
    PositionsRequest,
    PositionsResponse,
    StationsRequest,
    StationsResponse,
)

app = FastAPI(title="Kerykeion sidecar")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/natal", response_model=NatalResponse)
def natal(req: NatalRequest) -> NatalResponse:
    return compute_natal(req)


@app.post("/dual", response_model=DualResponse)
def dual(req: DualRequest) -> DualResponse:
    return compute_dual(req)


@app.post("/forecast", response_model=ForecastResponse)
def forecast(req: ForecastRequest) -> ForecastResponse:
    return compute_forecast(req)


@app.post("/mundane", response_model=MundaneResponse)
def mundane(req: MundaneRequest) -> MundaneResponse:
    return compute_mundane(req)


@app.post("/positions", response_model=PositionsResponse)
def positions(req: PositionsRequest) -> PositionsResponse:
    return compute_positions(req)


@app.post("/moon-phases", response_model=MoonPhasesResponse)
def moon_phases(req: MoonPhasesRequest) -> MoonPhasesResponse:
    return compute_moon_phases(req)


@app.post("/stations", response_model=StationsResponse)
def stations(req: StationsRequest) -> StationsResponse:
    return compute_stations(req)
