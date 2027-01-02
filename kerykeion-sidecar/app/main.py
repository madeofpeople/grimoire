"""Kerykeion sidecar: a thin FastAPI wrapper around the Kerykeion library."""

from __future__ import annotations

from fastapi import FastAPI

from .engine import compute_forecast, compute_mundane, compute_natal
from .models import (
    ForecastRequest,
    ForecastResponse,
    MundaneRequest,
    MundaneResponse,
    NatalRequest,
    NatalResponse,
)

app = FastAPI(title="Kerykeion sidecar")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/natal", response_model=NatalResponse)
def natal(req: NatalRequest) -> NatalResponse:
    return compute_natal(req)


@app.post("/forecast", response_model=ForecastResponse)
def forecast(req: ForecastRequest) -> ForecastResponse:
    return compute_forecast(req)


@app.post("/mundane", response_model=MundaneResponse)
def mundane(req: MundaneRequest) -> MundaneResponse:
    return compute_mundane(req)
