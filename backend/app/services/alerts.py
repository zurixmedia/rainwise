from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from hashlib import sha256
import math
import os
from typing import Any
from zoneinfo import ZoneInfo


@dataclass(frozen=True)
class AlertThresholds:
    rainfall_watch_6h_mm: float = 10.0
    heavy_rainfall_6h_mm: float = 25.0
    watch_probability_percent: float = 60.0
    watch_probability_rainfall_6h_mm: float = 5.0
    heavy_probability_percent: float = 70.0
    heavy_probability_rainfall_6h_mm: float = 15.0

    @classmethod
    def from_environment(cls) -> AlertThresholds:
        defaults = cls()
        values: dict[str, float] = {}
        for field_name in cls.__dataclass_fields__:
            env_name = f"RAINWISE_{field_name.upper()}"
            raw_value = os.getenv(env_name)
            if raw_value is None:
                continue
            try:
                value = float(raw_value)
            except ValueError as error:
                raise RuntimeError(f"{env_name} must be a finite number.") from error
            if not math.isfinite(value) or value < 0:
                raise RuntimeError(f"{env_name} must be a non-negative finite number.")
            values[field_name] = value
        return cls(**{**defaults.__dict__, **values})


DEFAULT_THRESHOLDS = AlertThresholds.from_environment()
LOCAL_TIMEZONE = ZoneInfo("Africa/Lagos")


def _number_at(values: Any, index: int) -> float | None:
    if not isinstance(values, list) or index >= len(values):
        return None
    value = values[index]
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if math.isfinite(value) else None


def _parse_forecast_time(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        return parsed.astimezone(LOCAL_TIMEZONE).replace(tzinfo=None)
    return parsed


def generate_rainfall_alerts(
    hourly: dict[str, Any],
    latitude: float,
    longitude: float,
    issued_at: str,
    area_label: str = "Selected coordinates",
    now: datetime | None = None,
    thresholds: AlertThresholds = DEFAULT_THRESHOLDS,
) -> list[dict[str, Any]]:
    times = hourly.get("time")
    precipitation = hourly.get("precipitation")
    probabilities = hourly.get("precipitation_probability")
    if not isinstance(times, list) or not isinstance(precipitation, list):
        return []

    current_time = now or datetime.now(LOCAL_TIMEZONE)
    if current_time.tzinfo is not None:
        current_time = current_time.astimezone(LOCAL_TIMEZONE).replace(tzinfo=None)
    current_time = current_time.replace(minute=0, second=0, microsecond=0)
    forecast_end = current_time + timedelta(hours=24)
    rows: list[tuple[datetime, float, float | None]] = []
    for index, value in enumerate(times):
        forecast_time = _parse_forecast_time(value)
        rainfall = _number_at(precipitation, index)
        if (
            forecast_time is None
            or rainfall is None
            or forecast_time < current_time
            or forecast_time >= forecast_end
        ):
            continue
        rows.append(
            (forecast_time, rainfall, _number_at(probabilities, index))
        )
    rows.sort(key=lambda row: row[0])

    windows: list[tuple[datetime, datetime, float, float | None]] = []
    for index in range(max(0, len(rows) - 5)):
        segment = rows[index : index + 6]
        if len(segment) != 6:
            continue
        if any(
            segment[offset + 1][0] - segment[offset][0] != timedelta(hours=1)
            for offset in range(5)
        ):
            continue
        rainfall_total = sum(row[1] for row in segment)
        known_probabilities = [row[2] for row in segment if row[2] is not None]
        probability_max = max(known_probabilities) if known_probabilities else None
        windows.append(
            (
                segment[0][0],
                segment[-1][0] + timedelta(hours=1),
                rainfall_total,
                probability_max,
            )
        )

    heavy_windows = [
        window
        for window in windows
        if window[2] >= thresholds.heavy_rainfall_6h_mm
        or (
            window[2] >= thresholds.heavy_probability_rainfall_6h_mm
            and window[3] is not None
            and window[3] >= thresholds.heavy_probability_percent
        )
    ]
    watch_windows = [
        window
        for window in windows
        if window[2] >= thresholds.rainfall_watch_6h_mm
        or (
            window[2] >= thresholds.watch_probability_rainfall_6h_mm
            and window[3] is not None
            and window[3] >= thresholds.watch_probability_percent
        )
    ]
    selected = heavy_windows or watch_windows
    if not selected:
        return []

    peak_window = max(selected, key=lambda window: window[2])
    start, end, rainfall_total, probability_max = peak_window
    is_heavy = bool(heavy_windows)
    alert_type = (
        "heavy_rainfall_advisory" if is_heavy else "rainfall_watch"
    )
    severity = "advisory" if is_heavy else "watch"
    window_identity = (
        f"{round(latitude, 3)}:{round(longitude, 3)}:"
        f"{alert_type}:{start.isoformat()}:{end.isoformat()}"
    )
    alert_id = sha256(window_identity.encode("utf-8")).hexdigest()[:20]
    return [
        {
            "id": alert_id,
            "type": alert_type,
            "severity": severity,
            "affected_area": {
                "label": area_label,
                "latitude": latitude,
                "longitude": longitude,
            },
            "expected_time_window": {
                "start": start.isoformat(),
                "end": end.isoformat(),
            },
            "evidence": {
                "forecast_rainfall_6h_mm": round(rainfall_total, 1),
                "maximum_precipitation_probability_percent": (
                    round(probability_max, 0)
                    if probability_max is not None
                    else None
                ),
            },
            "source": "Open-Meteo hourly forecast",
            "source_url": "https://open-meteo.com/en/docs",
            "issued_at": issued_at,
            "recommended_action": (
                "Review local official guidance, keep essential items accessible, "
                "and avoid walking or driving through floodwater."
                if is_heavy
                else "Monitor updated forecasts and local authority guidance; "
                "prepare essential items in case conditions change."
            ),
            "basis": "Rainwise provisional thresholds; not an official alert.",
            "status": "provisional",
        }
    ]
