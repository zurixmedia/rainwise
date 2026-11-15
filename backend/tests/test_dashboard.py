from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
import threading
import time
import unittest
from unittest.mock import patch
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from app import main
from app.services.weather import (
    ProviderRequestGate,
    WeatherData,
    WeatherProvider,
    WeatherProviderError,
)


class FakeResponse:
    status_code = 200
    ok = True
    headers = {}

    def __init__(self, payload):
        self.payload = payload

    def json(self):
        return self.payload


class FakeModel:
    def __init__(self):
        self.features = None

    def predict(self, _features):
        self.features = _features.copy()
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
        provider = WeatherProvider(
            max_retries=0,
            request_gate=ProviderRequestGate(),
        )
        test_model = FakeModel()
        with (
            patch.object(main, "_current_hour", return_value=self.now.replace(tzinfo=None)),
            patch.object(main, "model", test_model),
            patch.object(main, "weather_provider", provider),
            patch(
                "app.services.weather.requests.get",
                return_value=FakeResponse(self.payload),
            ) as request,
        ):
            result = main.dashboard(6.335, 5.6037)

        self.assertEqual(request.call_count, 1)
        requested_hourly_fields = set(
            request.call_args.kwargs["params"]["hourly"].split(",")
        )
        self.assertEqual(
            requested_hourly_fields,
            {
                "temperature_2m",
                "relative_humidity_2m",
                "precipitation",
                "surface_pressure",
                "wind_speed_10m",
                "cloud_cover",
                "precipitation_probability",
            },
        )
        self.assertEqual(result["freshness"]["status"], "fresh")
        self.assertEqual(result["current_weather"]["temperature_c"], 30.0)
        self.assertEqual(len(result["hourly_forecast"]), 24)
        self.assertEqual(
            result["rainfall_estimate"]["predicted_rainfall_next_24h_mm"],
            2.5,
        )
        self.assertEqual(result["exposure"]["status"], "unavailable")
        self.assertEqual(test_model.features.loc[0, "surface_pressure"], 1010.0)
        self.assertEqual(test_model.features.loc[0, "rain_previous_24h"], 0.0)

    def test_legacy_endpoints_reuse_the_same_cached_provider_payload(self):
        provider = WeatherProvider(
            max_retries=0,
            request_gate=ProviderRequestGate(),
        )
        with (
            patch.object(main, "_current_hour", return_value=self.now.replace(tzinfo=None)),
            patch.object(main, "model", FakeModel()),
            patch.object(main, "weather_provider", provider),
            patch(
                "app.services.weather.requests.get",
                return_value=FakeResponse(self.payload),
            ) as request,
        ):
            weather = main.weather(6.335, 5.6037)
            prediction = main.predictions(6.335, 5.6037)

        self.assertEqual(request.call_count, 1)
        self.assertEqual(weather["temperature_c"], 30.0)
        self.assertEqual(
            prediction["predicted_rainfall_next_24h_mm"],
            2.5,
        )

    def test_concurrent_dashboard_requests_share_one_outbound_slot(self):
        provider = WeatherProvider(
            max_retries=0,
            request_gate=ProviderRequestGate(),
        )
        active = [0]
        maximum_active = [0]
        guard = threading.Lock()

        def delayed_response(*_args, **_kwargs):
            with guard:
                active[0] += 1
                maximum_active[0] = max(maximum_active[0], active[0])
            time.sleep(0.05)
            with guard:
                active[0] -= 1
            return FakeResponse(self.payload)

        with (
            patch.object(main, "_current_hour", return_value=self.now.replace(tzinfo=None)),
            patch.object(main, "model", FakeModel()),
            patch.object(main, "weather_provider", provider),
            patch(
                "app.services.weather.requests.get",
                side_effect=delayed_response,
            ) as request,
        ):
            with ThreadPoolExecutor(max_workers=2) as executor:
                first = executor.submit(main.dashboard, 6.335, 5.6037)
                second = executor.submit(main.dashboard, 6.4, 5.7)
                first.result(timeout=3)
                second.result(timeout=3)

        self.assertEqual(request.call_count, 2)
        self.assertEqual(maximum_active[0], 1)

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
