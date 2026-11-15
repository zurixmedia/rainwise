# Rainwise

Rainwise is a weather and community-preparedness dashboard for Benin City, Edo
State. Forecast-based advisories are provisional and are not official flood
warnings or calibrated flood predictions.

## Backend

The FastAPI backend is in `backend`. Install `backend/requirements.txt`, then
start it from that folder with `uvicorn app.main:app --reload`.

The API keeps the existing `/api/weather` and `/api/predictions` endpoints and
adds `/api/dashboard?latitude=6.335&longitude=5.6037`. The dashboard combines
current provider weather, the next 24 hours of forecast measurements, the
experimental ML rainfall total, freshness metadata, exposure context, and
forecast-based advisories. A failure in the provider or model is returned as
partial data where possible.

Open-Meteo responses are cached in-process for 10 minutes and shared by the
weather, prediction, and dashboard routes. Identical concurrent requests are
coalesced. All live forecast requests also use one process-wide outbound lock,
so different locations cannot call Open-Meteo concurrently from the same
backend process. Provider retries are bounded; a numeric or HTTP-date
`Retry-After` is observed, and an excessive delay is not retried early. HTTP 429
starts a five-second minimum cooldown, extended to the provider's
`Retry-After` when it is longer. Calls during cooldown fail fast and may use a
stale cache entry. Expired cache data may be returned with
`freshness.status: "stale"` and its original fetch timestamp. Alerts are
suppressed when the forecast is stale.

The cache, in-flight coalescing, lock, and cooldown are process-local. They do
not coordinate multiple Render workers or instances; production scale-out
would require a shared cache and distributed lock/queue. The offline
`backend/fetch_weather.py` historical-data downloader makes a separate request
to Open-Meteo's historical API and is not part of the live API path or its
lock. Do not run that downloader on the same host concurrently with the live
service.

Rainfall alert thresholds are explicitly provisional and may be configured
with `RAINWISE_RAINFALL_WATCH_6H_MM`,
`RAINWISE_HEAVY_RAINFALL_6H_MM`,
`RAINWISE_WATCH_PROBABILITY_PERCENT`,
`RAINWISE_WATCH_PROBABILITY_RAINFALL_6H_MM`,
`RAINWISE_HEAVY_PROBABILITY_PERCENT`, and
`RAINWISE_HEAVY_PROBABILITY_RAINFALL_6H_MM`. Defaults are 10 mm and 25 mm in
six hours, with probability/rainfall combinations also considered. These are
Rainwise demonstration thresholds, not NIHSA thresholds.

NIHSA's accessible [Flood & drought information](https://www.nihsa.gov.ng/flood-drought)
page describes current seasonal outlook coverage at state level. The supplied
2026 annual community-map URL was unavailable during implementation, so no
LGA-, neighborhood-, or coordinate-level risk classification is imported.
Historical July–September 2026 context is not a current warning.

For browser access, the backend allows `http://localhost:3000` and
`http://localhost:3001`. Add any deployed frontend origin explicitly as a
comma-separated `RAINWISE_ALLOWED_ORIGINS` value in the backend deployment
environment; wildcard origins are ignored.

Run backend tests from `backend`:

```powershell
python -m unittest discover -s tests -v
```

## Frontend

The responsive Next.js application is in `frontend`. Its backend base URL is
configured by `NEXT_PUBLIC_API_BASE_URL` in `frontend/.env.local`.

```powershell
cd frontend
npm run typecheck
npm run build
npm run dev
```

The dashboard includes a clearly isolated simulated demo scenario. Demo data is
not sent as browser notifications, and background push delivery is not
implemented. Browser notification permission is requested only after an
explicit user action. Manual live refreshes are throttled to one per 10 seconds;
location changes request one combined dashboard response and there is no
automatic weather polling.
