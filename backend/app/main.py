from datetime import datetime, timedelta
import os
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import joblib
import pandas as pd

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .services.alerts import generate_rainfall_alerts
from .services.exposure import get_exposure_context
from .services.weather import WeatherData, WeatherProviderError, weather_provider


BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "data" / "rainwise_model.joblib"
model = joblib.load(MODEL_PATH)

app = FastAPI(title="Rainwise API", version="2.0.0")

default_origins = ["http://localhost:3000", "http://localhost:3001"]
configured_origins = os.getenv("RAINWISE_ALLOWED_ORIGINS", "")
allowed_origins = default_origins + [
    origin.strip()
    for origin in configured_origins.split(",")
    if origin.strip() and origin.strip() != "*"
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(allowed_origins)),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

FEATURES = [
    "precipitation",
    "relative_humidity_2m",
    "temperature_2m",
    "surface_pressure",
    "wind_speed_10m",
    "cloud_cover",
    "rain_previous_24h",
    "hour",
    "month",
]
LOCAL_TIMEZONE = ZoneInfo("Africa/Lagos")


def _current_hour() -> datetime:
    return datetime.now(LOCAL_TIMEZONE).replace(
        minute=0, second=0, microsecond=0, tzinfo=None
    )


def _get_weather_data(latitude: float, longitude: float) -> WeatherData:
    try:
        return weather_provider.get(latitude, longitude)
    except WeatherProviderError as error:
        raise HTTPException(
            status_code=502,
            detail=_provider_error_message(error),
        ) from error


def _provider_error_message(error: WeatherProviderError) -> str:
    detail = f"Weather provider unavailable: {error}"
    if (
        error.status_code is not None
        and f"HTTP {error.status_code}" not in detail
    ):
        detail += f" (HTTP {error.status_code})"
    return detail


def _current_weather(
    data: dict,
    latitude: float,
    longitude: float,
) -> dict:
    hourly = data.get("hourly", {})
    times = hourly.get("time", [])
    current_time = _current_hour()
    current_label = current_time.isoformat(timespec="minutes")
    try:
        index = times.index(current_label)
        values = {
            "temperature_c": hourly["temperature_2m"][index],
            "humidity_percent": hourly["relative_humidity_2m"][index],
            "precipitation_mm": hourly["precipitation"][index],
            "wind_speed_kmh": hourly["wind_speed_10m"][index],
            "cloud_cover_percent": hourly["cloud_cover"][index],
        }
    except (KeyError, IndexError, ValueError, TypeError) as error:
        raise HTTPException(
            status_code=422,
            detail="Current weather is unavailable in the provider response.",
        ) from error

    if any(pd.isna(value) for value in values.values()):
        raise HTTPException(
            status_code=422,
            detail="Current weather contains missing values.",
        )
    return {
        "latitude": latitude,
        "longitude": longitude,
        "time": current_label,
        **values,
    }


def _build_prediction(
    data: dict,
    latitude: float,
    longitude: float,
) -> dict:
    hourly = data.get("hourly", {})
    try:
        df = pd.DataFrame(hourly)
        times = pd.to_datetime(df["time"])
        if times.dt.tz is not None:
            times = times.dt.tz_convert(LOCAL_TIMEZONE).dt.tz_localize(None)
        df["time"] = times
        current_hour = pd.Timestamp(_current_hour())
        matches = df.index[df["time"] == current_hour].tolist()
        if not matches:
            raise ValueError("Current forecast hour is unavailable.")

        index = matches[0]
        if index < 23:
            raise ValueError("Not enough previous hourly rainfall data.")

        recent = df.iloc[index]
        features = {
            "precipitation": recent["precipitation"],
            "relative_humidity_2m": recent["relative_humidity_2m"],
            "temperature_2m": recent["temperature_2m"],
            "surface_pressure": recent["surface_pressure"],
            "wind_speed_10m": recent["wind_speed_10m"],
            "cloud_cover": recent["cloud_cover"],
            "rain_previous_24h": df["precipitation"]
            .iloc[index - 23 : index + 1]
            .sum(),
            "hour": current_hour.hour,
            "month": current_hour.month,
        }

        if any(pd.isna(value) for value in features.values()):
            raise ValueError("Weather data contains missing values.")

        X = pd.DataFrame([features], columns=FEATURES)
        prediction = max(0.0, float(model.predict(X)[0]))
        return {
            "location": {
                "latitude": latitude,
                "longitude": longitude,
            },
            "issued_at": current_hour.isoformat(),
            "predicted_rainfall_next_24h_mm": round(prediction, 2),
            "unit": "mm",
            "model": "Gradient Boosting",
            "status": "experimental",
        }
    except (KeyError, IndexError, ValueError) as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


def _hourly_forecast(data: dict) -> list[dict]:
    hourly = data.get("hourly", {})
    times = hourly.get("time", [])
    if not isinstance(times, list):
        return []

    current_hour = _current_hour()
    forecast_end = current_hour + timedelta(hours=24)
    fields = {
        "precipitation_mm": "precipitation",
        "precipitation_probability_percent": "precipitation_probability",
        "temperature_c": "temperature_2m",
        "humidity_percent": "relative_humidity_2m",
        "wind_speed_kmh": "wind_speed_10m",
        "cloud_cover_percent": "cloud_cover",
    }
    result: list[dict[str, Any]] = []
    for index, value in enumerate(times):
        if not isinstance(value, str):
            continue
        try:
            forecast_time = datetime.fromisoformat(value)
        except (TypeError, ValueError):
            continue
        if forecast_time.tzinfo is not None:
            forecast_time = forecast_time.astimezone(LOCAL_TIMEZONE).replace(
                tzinfo=None
            )
        if forecast_time < current_hour or forecast_time >= forecast_end:
            continue
        row: dict[str, Any] = {
            "time": forecast_time.isoformat(timespec="minutes")
        }
        for output_name, provider_name in fields.items():
            values = hourly.get(provider_name)
            row[output_name] = (
                values[index]
                if isinstance(values, list) and index < len(values)
                else None
            )
        result.append(row)
    return result


@app.get("/api/health")
def health():
    return {"status": "healthy", "model_loaded": model is not None}


@app.get("/api/locations")
def locations():
    return {
        "locations": [
            {
                "name": "Benin City",
                "state": "Edo",
                "country": "Nigeria",
                "latitude": 6.3350,
                "longitude": 5.6037,
            }
        ]
    }


@app.get("/api/weather")
def weather(
    latitude: float = Query(6.3350, ge=-90, le=90),
    longitude: float = Query(5.6037, ge=-180, le=180),
):
    result = _get_weather_data(latitude, longitude)
    response = _current_weather(result.payload, latitude, longitude)
    response["freshness"] = {
        "status": "stale" if result.stale else "fresh",
        "fetched_at": result.fetched_at,
    }
    return response


@app.get("/api/predictions")
def predictions(
    latitude: float = Query(6.3350, ge=-90, le=90),
    longitude: float = Query(5.6037, ge=-180, le=180),
):
    result = _get_weather_data(latitude, longitude)
    response = _build_prediction(result.payload, latitude, longitude)
    response["data_freshness"] = {
        "status": "stale" if result.stale else "fresh",
        "fetched_at": result.fetched_at,
    }
    return response


@app.get("/api/dashboard")
def dashboard(
    latitude: float = Query(6.3350, ge=-90, le=90),
    longitude: float = Query(5.6037, ge=-180, le=180),
):
    exposure = get_exposure_context(latitude, longitude)
    try:
        result = weather_provider.get(latitude, longitude)
    except WeatherProviderError as error:
        detail = _provider_error_message(error)
        return {
            "location": {"latitude": latitude, "longitude": longitude},
            "current_weather": None,
            "hourly_forecast": [],
            "rainfall_estimate": None,
            "freshness": {
                "status": "unavailable",
                "fetched_at": None,
                "provider": "Open-Meteo",
            },
            "exposure": exposure,
            "alerts": [],
            "alert_status": "unavailable",
            "errors": {"weather": detail, "prediction": detail},
        }

    errors: dict[str, str] = {}
    try:
        current_weather = _current_weather(
            result.payload, latitude, longitude
        )
    except HTTPException as error:
        current_weather = None
        errors["weather"] = str(error.detail)

    try:
        prediction = _build_prediction(
            result.payload, latitude, longitude
        )
    except HTTPException as error:
        prediction = None
        errors["prediction"] = str(error.detail)

    hourly_data = result.payload.get("hourly", {})
    hourly_forecast = _hourly_forecast(result.payload)
    issued_at = datetime.now(LOCAL_TIMEZONE).isoformat()
    alerts = (
        generate_rainfall_alerts(
            hourly_data,
            latitude,
            longitude,
            issued_at,
        )
        if not result.stale
        else []
    )
    return {
        "location": {"latitude": latitude, "longitude": longitude},
        "current_weather": current_weather,
        "hourly_forecast": hourly_forecast,
        "rainfall_estimate": prediction,
        "freshness": {
            "status": "stale" if result.stale else "fresh",
            "fetched_at": result.fetched_at,
            "provider": "Open-Meteo",
        },
        "exposure": exposure,
        "alerts": alerts,
        "alert_status": (
            "suppressed_stale_data" if result.stale else "provisional"
        ),
        "errors": errors,
    }
