from concurrent.futures import ThreadPoolExecutor
import threading
import time
import unittest
from unittest.mock import patch

from app.services.weather import WeatherProvider, WeatherProviderError


class FakeResponse:
    def __init__(self, status_code=200, payload=None, headers=None):
        self.status_code = status_code
        self.payload = payload or {"hourly": {"time": []}}
        self.headers = headers or {}
        self.ok = 200 <= status_code < 400

    def json(self):
        return self.payload


class WeatherProviderTests(unittest.TestCase):
    def test_rounding_and_cache_reuse(self):
        provider = WeatherProvider()
        with patch(
            "app.services.weather.requests.get",
            return_value=FakeResponse(),
        ) as request:
            first = provider.get(6.33512, 5.60371)
            second = provider.get(6.33514, 5.60374)

        self.assertEqual(request.call_count, 1)
        self.assertEqual(first.fetched_at, second.fetched_at)
        self.assertFalse(second.stale)

    def test_cache_expires_and_is_refreshed(self):
        elapsed = [0.0]
        provider = WeatherProvider(
            cache_ttl_seconds=10,
            monotonic=lambda: elapsed[0],
        )
        with patch(
            "app.services.weather.requests.get",
            side_effect=[FakeResponse(), FakeResponse()],
        ) as request:
            provider.get(6.335, 5.6037)
            elapsed[0] = 10.1
            provider.get(6.335, 5.6037)

        self.assertEqual(request.call_count, 2)

    def test_retry_after_is_respected(self):
        provider = WeatherProvider(max_retries=1)
        with patch(
            "app.services.weather.requests.get",
            side_effect=[
                FakeResponse(429, headers={"Retry-After": "2"}),
                FakeResponse(),
            ],
        ) as request, patch.object(provider, "_sleep") as sleep:
            provider.get(6.335, 5.6037)

        self.assertEqual(request.call_count, 2)
        sleep.assert_called_once_with(2.0)

    def test_long_retry_after_is_not_retried_early(self):
        provider = WeatherProvider(max_retries=2, max_retry_after_seconds=10)
        with patch(
            "app.services.weather.requests.get",
            return_value=FakeResponse(429, headers={"Retry-After": "60"}),
        ) as request, patch.object(provider, "_sleep") as sleep:
            with self.assertRaises(WeatherProviderError):
                provider.get(6.335, 5.6037)

        self.assertEqual(request.call_count, 1)
        sleep.assert_not_called()

    def test_stale_data_is_returned_after_rate_limit(self):
        elapsed = [0.0]
        provider = WeatherProvider(
            cache_ttl_seconds=10,
            max_retries=1,
            monotonic=lambda: elapsed[0],
        )
        original = FakeResponse(payload={"hourly": {"time": ["original"]}})
        rate_limited = FakeResponse(429, headers={"Retry-After": "0"})
        with patch(
            "app.services.weather.requests.get",
            side_effect=[original, rate_limited, rate_limited],
        ), patch.object(provider, "_sleep"):
            first = provider.get(6.335, 5.6037)
            elapsed[0] = 10.1
            stale = provider.get(6.335, 5.6037)

        self.assertTrue(stale.stale)
        self.assertEqual(stale.fetched_at, first.fetched_at)
        self.assertEqual(stale.payload["hourly"]["time"], ["original"])

    def test_concurrent_requests_are_coalesced(self):
        provider = WeatherProvider()
        started = threading.Event()

        def delayed_response(*_args, **_kwargs):
            started.set()
            time.sleep(0.05)
            return FakeResponse()

        with patch(
            "app.services.weather.requests.get",
            side_effect=delayed_response,
        ) as request:
            with ThreadPoolExecutor(max_workers=2) as executor:
                first = executor.submit(provider.get, 6.335, 5.6037)
                self.assertTrue(started.wait(timeout=1))
                second = executor.submit(provider.get, 6.335, 5.6037)
                first.result(timeout=2)
                second.result(timeout=2)

        self.assertEqual(request.call_count, 1)


if __name__ == "__main__":
    unittest.main()
