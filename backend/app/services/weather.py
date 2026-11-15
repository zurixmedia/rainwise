from __future__ import annotations

from concurrent.futures import Future
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import math
import threading
import time
from typing import Any

import requests


WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
HOURLY_FIELDS = (
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "surface_pressure",
    "wind_speed_10m",
    "cloud_cover",
    "precipitation_probability",
)
FORECAST_PARAMETERS = {
    "hourly": ",".join(HOURLY_FIELDS),
    "past_days": 2,
    "forecast_days": 2,
    "timezone": "Africa/Lagos",
}


class WeatherProviderError(RuntimeError):
    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class WeatherData:
    payload: dict[str, Any]
    fetched_at: str
    stale: bool


@dataclass(frozen=True)
class _CacheEntry:
    payload: dict[str, Any]
    fetched_at: str
    expires_at: float


class ProviderRequestGate:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.cooldown_until = 0.0


_PROCESS_PROVIDER_GATE = ProviderRequestGate()


class WeatherProvider:
    def __init__(
        self,
        cache_ttl_seconds: float = 600,
        max_retries: int = 2,
        base_backoff_seconds: float = 0.5,
        max_retry_after_seconds: float = 10,
        cooldown_seconds: float = 5,
        timeout_seconds: float = 20,
        sleep=time.sleep,
        monotonic=time.monotonic,
        request_gate: ProviderRequestGate | None = None,
    ):
        self.cache_ttl_seconds = cache_ttl_seconds
        self.max_retries = max_retries
        self.base_backoff_seconds = base_backoff_seconds
        self.max_retry_after_seconds = max_retry_after_seconds
        self.cooldown_seconds = cooldown_seconds
        self.timeout_seconds = timeout_seconds
        self._sleep = sleep
        self._monotonic = monotonic
        self._request_gate = request_gate or _PROCESS_PROVIDER_GATE
        self._cache: dict[tuple[Any, ...], _CacheEntry] = {}
        self._inflight: dict[tuple[Any, ...], Future[WeatherData]] = {}
        self._lock = threading.Lock()

    def get(self, latitude: float, longitude: float) -> WeatherData:
        params = {
            **FORECAST_PARAMETERS,
            "latitude": round(latitude, 3),
            "longitude": round(longitude, 3),
        }
        key = tuple(sorted(params.items()))

        with self._lock:
            cached = self._cache.get(key)
            if cached and cached.expires_at > self._monotonic():
                return WeatherData(cached.payload, cached.fetched_at, stale=False)

            pending = self._inflight.get(key)
            if pending is None:
                pending = Future()
                self._inflight[key] = pending
                is_owner = True
            else:
                is_owner = False

        if not is_owner:
            return pending.result()

        try:
            payload = self._fetch(params)
            fetched_at = datetime.now(timezone.utc).isoformat()
            result = WeatherData(payload, fetched_at, stale=False)
            with self._lock:
                self._cache[key] = _CacheEntry(
                    payload=payload,
                    fetched_at=fetched_at,
                    expires_at=self._monotonic() + self.cache_ttl_seconds,
                )
            pending.set_result(result)
            return result
        except WeatherProviderError as error:
            with self._lock:
                stale_entry = self._cache.get(key)
            if stale_entry is not None:
                result = WeatherData(
                    stale_entry.payload,
                    stale_entry.fetched_at,
                    stale=True,
                )
                pending.set_result(result)
                return result
            pending.set_exception(error)
            raise
        finally:
            with self._lock:
                if self._inflight.get(key) is pending:
                    del self._inflight[key]

    def clear(self) -> None:
        with self._lock:
            self._cache.clear()
            self._inflight.clear()

    def _fetch(self, params: dict[str, Any]) -> dict[str, Any]:
        with self._request_gate.lock:
            cooldown_remaining = (
                self._request_gate.cooldown_until - self._monotonic()
            )
            if cooldown_remaining > 0:
                raise WeatherProviderError(
                    "Weather provider cooldown active after HTTP 429 "
                    f"({math.ceil(cooldown_remaining)} seconds remaining).",
                    status_code=429,
                )
            self._request_gate.cooldown_until = 0.0
            return self._fetch_serialized(params)

    def _fetch_serialized(self, params: dict[str, Any]) -> dict[str, Any]:
        for attempt in range(self.max_retries + 1):
            try:
                response = requests.get(
                    WEATHER_URL,
                    params=params,
                    timeout=self.timeout_seconds,
                )
            except requests.RequestException as error:
                if attempt < self.max_retries:
                    self._sleep(self.base_backoff_seconds * (2**attempt))
                    continue
                raise WeatherProviderError(
                    f"Weather provider request failed: {error}"
                ) from error

            if response.status_code == 429:
                retry_after = self._retry_after_seconds(response)
                cooldown_delay = max(
                    self.cooldown_seconds,
                    retry_after if retry_after is not None else 0.0,
                )
                self._request_gate.cooldown_until = max(
                    self._request_gate.cooldown_until,
                    self._monotonic() + cooldown_delay,
                )
                if (
                    attempt < self.max_retries
                    and retry_after is not None
                    and retry_after <= self.max_retry_after_seconds
                ):
                    self._sleep(max(retry_after, self.cooldown_seconds))
                    if (
                        self._monotonic()
                        >= self._request_gate.cooldown_until
                    ):
                        self._request_gate.cooldown_until = 0.0
                    continue
                if (
                    attempt < self.max_retries
                    and retry_after is None
                ):
                    self._sleep(
                        max(
                            self.base_backoff_seconds * (2**attempt),
                            self.cooldown_seconds,
                        )
                    )
                    if (
                        self._monotonic()
                        >= self._request_gate.cooldown_until
                    ):
                        self._request_gate.cooldown_until = 0.0
                    continue
                raise WeatherProviderError(
                    "Weather provider rate limit reached (HTTP 429).",
                    status_code=429,
                )

            if response.status_code >= 500 and attempt < self.max_retries:
                self._sleep(self.base_backoff_seconds * (2**attempt))
                continue
            if not response.ok:
                raise WeatherProviderError(
                    f"Weather provider returned HTTP {response.status_code}.",
                    status_code=response.status_code,
                )

            try:
                payload = response.json()
            except ValueError as error:
                raise WeatherProviderError(
                    "Weather provider returned invalid JSON."
                ) from error
            if (
                not isinstance(payload, dict)
                or not isinstance(payload.get("hourly"), dict)
                or not isinstance(payload["hourly"].get("time"), list)
            ):
                raise WeatherProviderError(
                    "Weather provider returned an incomplete forecast."
                )
            return payload

        raise WeatherProviderError("Weather provider retry limit reached.")

    @staticmethod
    def _retry_after_seconds(response: requests.Response) -> float | None:
        value = response.headers.get("Retry-After")
        if not value:
            return None
        try:
            seconds = float(value)
            return max(0.0, seconds) if math.isfinite(seconds) else None
        except ValueError:
            try:
                retry_at = parsedate_to_datetime(value)
            except (TypeError, ValueError, OverflowError):
                return None
            if retry_at.tzinfo is None:
                retry_at = retry_at.replace(tzinfo=timezone.utc)
            return max(
                0.0,
                (retry_at - datetime.now(timezone.utc)).total_seconds(),
            )


weather_provider = WeatherProvider()
