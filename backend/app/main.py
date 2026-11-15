
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo

import joblib
import pandas as pd
import requests

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "data" / "rainwise_model.joblib"

model = joblib.load(MODEL_PATH)

app = FastAPI(title="Rainwise API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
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

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"


def get_weather_data(latitude: float, longitude: float):
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "hourly": ",".join(FEATURES[:6]),
        "past_days": 2,
        "forecast_days": 2,
        "timezone": "Africa/Lagos",
    }

    try:
        response = requests.get(WEATHER_URL, params=params, timeout=30)
        response.raise_for_status()
        return response.json()
    except requests.RequestException as error:
        raise HTTPException(
            status_code=502,
            detail=f"Weather provider unavailable: {error}"
        )


def build_prediction(latitude: float, longitude: float):
    data = get_weather_data(latitude, longitude)
    hourly = data.get("hourly", {})

    try:
        df = pd.DataFrame(hourly)
        df["time"] = pd.to_datetime(df["time"])

        now = datetime.now(ZoneInfo("Africa/Lagos"))
        current_hour = pd.Timestamp(now.replace(
            minute=0, second=0, microsecond=0
        ).replace(tzinfo=None))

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
            "rain_previous_24h": df["precipitation"].iloc[index - 23:index + 1].sum(),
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
        raise HTTPException(status_code=422, detail=str(error))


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
    data = get_weather_data(latitude, longitude)
    hourly = data["hourly"]

    now = datetime.now(ZoneInfo("Africa/Lagos"))
    current_hour = pd.Timestamp(now.replace(
        minute=0, second=0, microsecond=0
    ).replace(tzinfo=None))

    times = pd.to_datetime(hourly["time"])
    matches = times[times == current_hour]

    if len(matches) == 0:
        raise HTTPException(status_code=422, detail="Current weather unavailable.")

    index = times.get_loc(current_hour)

    return {
        "latitude": latitude,
        "longitude": longitude,
        "time": str(hourly["time"][index]),
        "temperature_c": hourly["temperature_2m"][index],
        "humidity_percent": hourly["relative_humidity_2m"][index],
        "precipitation_mm": hourly["precipitation"][index],
        "wind_speed_kmh": hourly["wind_speed_10m"][index],
        "cloud_cover_percent": hourly["cloud_cover"][index],
    }


@app.get("/api/predictions")
def predictions(
    latitude: float = Query(6.3350, ge=-90, le=90),
    longitude: float = Query(5.6037, ge=-180, le=180),
):
    return build_prediction(latitude, longitude)
