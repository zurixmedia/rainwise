from datetime import datetime, timedelta
import unittest
from unittest.mock import patch
from zoneinfo import ZoneInfo

from app import main
from app.services.weather import WeatherData, WeatherProviderError
from fastapi import HTTPException


class FakeModel:
    def predict(self, _features):
        return [2.5]


def provider_payload(now: datetime, rainfall_value: float = 0.0) -> dict:
    start = now.replace(tzinfo=None) - timedelta(hours=30)
    times = [
        (start + timedelta(hours=index)).isoformat(timespec="minutes")
        for index in range(60)
    ]
    return {
        "hourly": {
            "time": times,
            "temperature_2m": [30.0] * len(times),
            "relative_humidity_2m": [55.0] * len(times),
            "precipitation": [rainfall_value] * len(times),
            "surface_pressure": [1010.0] * len(times),
            "wind_speed_10m": [8.0] * len(times),
            "cloud_cover": [20.0] * len(times),
            "precipitation_probability": [75.0] * len(times),
        }
    }


class DashboardEndpointTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime.now(ZoneInfo("Africa/Lagos")).replace(
            minute=0, second=0, microsecond=0
        )
        self.payload = provider_payload(self.now)
        self.weather_data = WeatherData(
            self.payload,
            fetched_at=self.now.isoformat(),
            stale=False,
        )

    def test_combined_dashboard_returns_weather_forecast_and_estimate(self):
        with (
            patch.object(main, "_current_hour", return_value=self.now.replace(tzinfo=None)),
            patch.object(main, "model", FakeModel()),
            patch.object(main.weather_provider, "get", return_value=self.weather_data),
        ):
            result = main.dashboard(6.335, 5.6037)

        self.assertEqual(result["freshness"]["status"], "fresh")
        self.assertEqual(result["current_weather"]["temperature_c"], 30.0)
        self.assertEqual(len(result["hourly_forecast"]), 24)
        self.assertEqual(
            result["rainfall_estimate"]["predicted_rainfall_next_24h_mm"],
            2.5,
        )
        self.assertEqual(result["exposure"]["status"], "unavailable")

    def test_stale_data_is_labelled_and_does_not_generate_alerts(self):
        heavy_payload = provider_payload(self.now, rainfall_value=6.0)
        stale_data = WeatherData(
            heavy_payload,
            fetched_at="2026-11-15T10:00:00+00:00",
            stale=True,
        )
        with (
            patch.object(main, "_current_hour", return_value=self.now.replace(tzinfo=None)),
            patch.object(main, "model", FakeModel()),
            patch.object(main.weather_provider, "get", return_value=stale_data),
        ):
            result = main.dashboard(6.335, 5.6037)

        self.assertEqual(result["freshness"]["status"], "stale")
        self.assertEqual(result["alert_status"], "suppressed_stale_data")
        self.assertEqual(result["alerts"], [])

    def test_provider_failure_returns_partial_dashboard_response(self):
        with patch.object(
            main.weather_provider,
            "get",
            side_effect=WeatherProviderError(
                "Weather provider rate limit reached (HTTP 429).",
                status_code=429,
            ),
        ):
            result = main.dashboard(6.335, 5.6037)

        self.assertEqual(result["freshness"]["status"], "unavailable")
        self.assertIsNone(result["current_weather"])
        self.assertIsNone(result["rainfall_estimate"])
        self.assertIn("429", result["errors"]["weather"])

    def test_prediction_failure_does_not_hide_current_weather(self):
        with (
            patch.object(main, "_current_hour", return_value=self.now.replace(tzinfo=None)),
            patch.object(main.weather_provider, "get", return_value=self.weather_data),
            patch.object(
                main,
                "_build_prediction",
                side_effect=HTTPException(
                    status_code=422,
                    detail="Model estimate unavailable.",
                ),
            ),
        ):
            result = main.dashboard(6.335, 5.6037)

        self.assertEqual(result["current_weather"]["temperature_c"], 30.0)
        self.assertIsNone(result["rainfall_estimate"])
        self.assertEqual(
            result["errors"]["prediction"],
            "Model estimate unavailable.",
        )
        self.assertNotIn("weather", result["errors"])


if __name__ == "__main__":
    unittest.main()
