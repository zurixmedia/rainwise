from concurrent.futures import ThreadPoolExecutor
import threading
import time
import unittest
from unittest.mock import patch

from app.services.weather import (
    ProviderRequestGate,
    WeatherProvider,
    WeatherProviderError,
)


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
        provider = WeatherProvider(request_gate=ProviderRequestGate())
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
            request_gate=ProviderRequestGate(),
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
        elapsed = [0.0]

        def advance_clock(seconds):
            elapsed[0] += seconds

        provider = WeatherProvider(
            max_retries=1,
            cooldown_seconds=5,
            monotonic=lambda: elapsed[0],
            sleep=advance_clock,
            request_gate=ProviderRequestGate(),
        )
        with patch(
            "app.services.weather.requests.get",
            side_effect=[
                FakeResponse(429, headers={"Retry-After": "7"}),
                FakeResponse(),
            ],
        ) as request:
            provider.get(6.335, 5.6037)

        self.assertEqual(request.call_count, 2)
        self.assertEqual(elapsed[0], 7.0)

    def test_long_retry_after_is_not_retried_early(self):
        provider = WeatherProvider(
            max_retries=2,
            max_retry_after_seconds=10,
            request_gate=ProviderRequestGate(),
        )
        with patch(
            "app.services.weather.requests.get",
            return_value=FakeResponse(429, headers={"Retry-After": "60"}),
        ) as request, patch.object(provider, "_sleep") as sleep:
            with self.assertRaises(WeatherProviderError):
                provider.get(6.335, 5.6037)

        self.assertEqual(request.call_count, 1)
        sleep.assert_not_called()

    def test_429_cooldown_blocks_other_locations_and_provider_instances(self):
        elapsed = [0.0]
        gate = ProviderRequestGate()
        first_provider = WeatherProvider(
            max_retries=0,
            monotonic=lambda: elapsed[0],
            request_gate=gate,
        )
        second_provider = WeatherProvider(
            max_retries=0,
            monotonic=lambda: elapsed[0],
            request_gate=gate,
        )
        with patch(
            "app.services.weather.requests.get",
            side_effect=[
                FakeResponse(429, headers={"Retry-After": "60"}),
                FakeResponse(),
            ],
        ) as request:
            with self.assertRaises(WeatherProviderError):
                first_provider.get(6.335, 5.6037)
            with self.assertRaises(WeatherProviderError):
                second_provider.get(6.4, 5.7)
            self.assertEqual(request.call_count, 1)
            elapsed[0] = 60.0
            second_provider.get(6.4, 5.7)

        self.assertEqual(request.call_count, 2)

    def test_stale_data_is_returned_after_rate_limit(self):
        elapsed = [0.0]
        provider = WeatherProvider(
            cache_ttl_seconds=10,
            max_retries=1,
            monotonic=lambda: elapsed[0],
            sleep=lambda seconds: elapsed.__setitem__(0, elapsed[0] + seconds),
            request_gate=ProviderRequestGate(),
        )
        original = FakeResponse(payload={"hourly": {"time": ["original"]}})
        rate_limited = FakeResponse(429, headers={"Retry-After": "0"})
        with patch(
            "app.services.weather.requests.get",
            side_effect=[original, rate_limited, rate_limited],
        ):
            first = provider.get(6.335, 5.6037)
            elapsed[0] = 10.1
            stale = provider.get(6.335, 5.6037)

        self.assertTrue(stale.stale)
        self.assertEqual(stale.fetched_at, first.fetched_at)
        self.assertEqual(stale.payload["hourly"]["time"], ["original"])

    def test_concurrent_requests_are_coalesced(self):
        provider = WeatherProvider(request_gate=ProviderRequestGate())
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

    def test_provider_gate_serializes_different_locations_across_instances(self):
        gate = ProviderRequestGate()
        providers = [
            WeatherProvider(request_gate=gate),
            WeatherProvider(request_gate=gate),
        ]
        active = [0]
        maximum_active = [0]
        lock = threading.Lock()

        def delayed_response(*_args, **_kwargs):
            with lock:
                active[0] += 1
                maximum_active[0] = max(maximum_active[0], active[0])
            time.sleep(0.05)
            with lock:
                active[0] -= 1
            return FakeResponse()

        with patch(
            "app.services.weather.requests.get",
            side_effect=delayed_response,
        ) as request:
            with ThreadPoolExecutor(max_workers=2) as executor:
                first = executor.submit(
                    providers[0].get, 6.335, 5.6037
                )
                second = executor.submit(
                    providers[1].get, 6.4, 5.7
                )
                first.result(timeout=2)
                second.result(timeout=2)

        self.assertEqual(request.call_count, 2)
        self.assertEqual(maximum_active[0], 1)


if __name__ == "__main__":
    unittest.main()
