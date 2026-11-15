"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertCircle,
  Cloud,
  CloudRain,
  CloudSun,
  Droplets,
  RefreshCw,
  ShieldCheck,
  Wind,
} from "lucide-react";
import {
  AlertFeed,
  ReadinessSummary,
} from "@/components/alert-panels";
import HourlyForecast from "@/components/hourly-forecast";
import LocationControls from "@/components/location-controls";
import MetricCard from "@/components/metric-card";
import NotificationCenter from "@/components/notification-center";
import PredictionCard from "@/components/prediction-card";
import PreparednessCard from "@/components/preparedness-card";
import Sidebar from "@/components/sidebar";
import {
  getDashboard,
  getLocations,
  type DashboardResponse,
  type Location,
} from "@/lib/api";
import { createDemoDashboard } from "@/lib/demo";
import { coordinatesLabel, formatWeatherTime } from "@/lib/format";

const DEFAULT_LOCATION: Location = {
  name: "Benin City",
  state: "Edo",
  country: "Nigeria",
  latitude: 6.335,
  longitude: 5.6037,
};
const MANUAL_REFRESH_COOLDOWN_MS = 10_000;

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please retry.";
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export default function Dashboard() {
  const [location, setLocation] = useState<Location>(DEFAULT_LOCATION);
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [demoMode, setDemoMode] = useState(false);
  const [refreshCooldownUntil, setRefreshCooldownUntil] = useState(0);
  const [refreshRemainingSeconds, setRefreshRemainingSeconds] = useState(0);
  const refreshCooldownUntilRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const requestTimer = window.setTimeout(() => {
      getLocations(controller.signal)
        .then(setLocations)
        .catch((error: unknown) => {
          if (!isAbortError(error)) {
            setLocations([]);
            setLocationsError(errorMessage(error));
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLocationsLoading(false);
        });
    }, 0);
    return () => {
      window.clearTimeout(requestTimer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setDashboard(null);
    setDashboardError(null);
    setDashboardLoading(true);
    const requestTimer = window.setTimeout(() => {
      getDashboard(location.latitude, location.longitude, controller.signal)
        .then((response) => {
          if (controller.signal.aborted) return;
          setDashboard(response);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted && !isAbortError(error)) {
            setDashboard(null);
            setDashboardError(errorMessage(error));
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setDashboardLoading(false);
        });
    }, 0);
    return () => {
      window.clearTimeout(requestTimer);
      controller.abort();
    };
  }, [location.latitude, location.longitude, retryCount]);

  useEffect(() => {
    if (!refreshCooldownUntil) return;
    const updateRemaining = () => {
      const remaining = Math.max(
        0,
        Math.ceil((refreshCooldownUntil - Date.now()) / 1000),
      );
      setRefreshRemainingSeconds(remaining);
      if (remaining === 0) setRefreshCooldownUntil(0);
    };
    updateRemaining();
    const interval = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(interval);
  }, [refreshCooldownUntil]);

  const refreshData = useCallback(() => {
    const now = Date.now();
    if (
      demoMode ||
      dashboardLoading ||
      now < refreshCooldownUntilRef.current
    ) {
      return;
    }
    const cooldownUntil = now + MANUAL_REFRESH_COOLDOWN_MS;
    refreshCooldownUntilRef.current = cooldownUntil;
    setRefreshCooldownUntil(cooldownUntil);
    setRefreshRemainingSeconds(
      Math.ceil(MANUAL_REFRESH_COOLDOWN_MS / 1000),
    );
    setRetryCount((count) => count + 1);
  }, [dashboardLoading, demoMode]);

  const selectLocation = useCallback((nextLocation: Location) => {
    setLocation(nextLocation);
  }, []);

  const selectCoordinates = useCallback(
    (latitude: number, longitude: number) => {
      const savedLocation = locations.find(
        (item) =>
          item.latitude === latitude && item.longitude === longitude,
      );
      setLocation(
        savedLocation ?? {
          ...DEFAULT_LOCATION,
          name: "Custom coordinates",
          state: "Selected area",
          country: "",
          latitude,
          longitude,
        },
      );
    },
    [locations],
  );

  const selectedLocationName = useMemo(
    () =>
      location.country
        ? `${location.name}, ${location.state}, ${location.country}`
        : location.name,
    [location],
  );
  const demoDashboard = useMemo(
    () => (demoMode ? createDemoDashboard(location) : null),
    [
      demoMode,
      location.latitude,
      location.longitude,
      location.name,
    ],
  );
  const visibleDashboard = demoMode ? demoDashboard : dashboard;
  const weather = visibleDashboard?.current_weather ?? null;
  const weatherError = demoMode
    ? null
    : dashboardError ?? dashboard?.errors.weather ?? null;
  const predictionError = demoMode
    ? null
    : dashboardError ?? dashboard?.errors.prediction ?? null;
  const dataLoading = !demoMode && dashboardLoading;
  const alerts = visibleDashboard?.alerts ?? [];
  const freshness = visibleDashboard?.freshness.status ?? "unavailable";
  const weatherUpdatedTime = weather ? formatWeatherTime(weather.time) : null;
  const anyDataError =
    !demoMode &&
    (dashboardError ||
      dashboard?.errors.weather ||
      dashboard?.errors.prediction);
  const apiUnavailable = !demoMode && !dashboard && Boolean(dashboardError);

  return (
    <div className="app-shell min-h-screen" id="overview">
      <Sidebar />
      <main className="main-content">
        <header className="topbar">
          <a className="mobile-brand" href="#overview">
            <span className="brand-mark">
              <CloudSun size={20} aria-hidden="true" />
            </span>
            <strong>rainwise</strong>
          </a>
          <div className="breadcrumb">
            <span>Climate intelligence</span>
            <span className="breadcrumb-divider">/</span>
            <strong>Early warning</strong>
          </div>
          <div className="topbar-right">
            <span className="timezone-label">WEST AFRICA TIME</span>
            <span
              className={`api-status${dashboard ? " is-online" : ""}${
                apiUnavailable ? " is-offline" : ""
              }`}
              role="status"
            >
              <span className="status-dot" />
              {dashboardLoading
                ? "Connecting"
                : dashboard
                  ? "API ready"
                  : dashboardError
                    ? "API unavailable"
                    : "Awaiting data"}
            </span>
          </div>
        </header>

        <nav className="mobile-nav" aria-label="Main navigation">
          <a className="mobile-nav-link" href="#overview">
            Overview
          </a>
          <a className="mobile-nav-link" href="#local-weather">
            Local conditions
          </a>
          <a className="mobile-nav-link" href="#preparedness">
            Preparedness
          </a>
          <a className="mobile-nav-link" href="#notifications">
            Notifications
          </a>
        </nav>

        <div className="dashboard-content">
          <section className="page-heading">
            <div>
              <div className="heading-kicker">
                <span className="kicker-line" />
                LOCAL CLIMATE BRIEFING
              </div>
              <h1>
                Weather, with a little more <em>foresight.</em>
              </h1>
              <p>
                Local rainfall monitoring and preparedness context for{" "}
                {location.name}.
              </p>
            </div>
            <div className="heading-actions">
              <button
                className={`button ${
                  demoMode ? "button-demo-active" : "button-secondary"
                }`}
                type="button"
                onClick={() => setDemoMode((active) => !active)}
                aria-pressed={demoMode}
              >
                {demoMode ? "Return to live data" : "View demo scenario"}
              </button>
              <button
                className="button button-secondary refresh-button"
                type="button"
                onClick={refreshData}
                disabled={
                  dataLoading || demoMode || refreshRemainingSeconds > 0
                }
              >
                <RefreshCw
                  size={15}
                  className={dataLoading ? "loading-icon" : ""}
                  aria-hidden="true"
                />
                <span>
                  {refreshRemainingSeconds > 0
                    ? `Refresh in ${refreshRemainingSeconds}s`
                    : "Refresh data"}
                </span>
              </button>
            </div>
          </section>

          {demoMode && (
            <div className="demo-banner" role="status">
              <strong>DEMO / SIMULATED</strong>
              <span>
                This separate scenario is not live weather, does not alter model
                results, and cannot send browser notifications.
              </span>
            </div>
          )}

          {anyDataError && (
            <div className="service-error-banner" role="status">
              <AlertCircle size={17} aria-hidden="true" />
              <div className="service-error-copy">
                <strong>Some live data is unavailable.</strong>
                {dashboardError && <span>{dashboardError}</span>}
                {dashboard?.errors.weather &&
                dashboard.errors.weather === dashboard.errors.prediction ? (
                  <span>
                    Weather data and rainfall estimate:{" "}
                    {dashboard.errors.weather}
                  </span>
                ) : (
                  <>
                    {dashboard?.errors.weather && (
                  <span>Current conditions: {dashboard.errors.weather}</span>
                    )}
                    {dashboard?.errors.prediction && (
                  <span>Rainfall estimate: {dashboard.errors.prediction}</span>
                    )}
                  </>
                )}
              </div>
              <button
                className="text-button banner-retry"
                type="button"
                onClick={refreshData}
                disabled={refreshRemainingSeconds > 0 || dataLoading}
              >
                {refreshRemainingSeconds > 0
                  ? `Retry in ${refreshRemainingSeconds}s`
                  : "Retry"}
              </button>
            </div>
          )}

          <section className="weather-hero" aria-labelledby="weather-heading">
            <div className="hero-glow" aria-hidden="true" />
            <div className="hero-main">
              <div
                className={`hero-location-line ${
                  freshness === "stale" && !demoMode ? "is-stale" : ""
                }`}
              >
                <span className="hero-live-dot" />
                {demoMode
                  ? "DEMO / SIMULATED"
                  : freshness === "stale"
                    ? "STALE DATA"
                    : freshness === "fresh"
                      ? "RECENT PROVIDER DATA"
                      : "WEATHER DATA"}
                <span className="hero-divider">·</span>
                {demoMode
                  ? "Simulated heavy-rainfall scenario"
                  : weatherUpdatedTime
                    ? `Observation ${weatherUpdatedTime}`
                    : "Awaiting latest observation"}
              </div>
              <div className="hero-location">
                <h2 id="weather-heading">{location.name}</h2>
                <span>
                  {location.state}
                  {location.country ? `, ${location.country}` : ""}
                </span>
              </div>
              <div className="hero-temperature">
                {dataLoading ? (
                  <div
                    className="skeleton temperature-skeleton"
                    aria-label="Loading temperature"
                  />
                ) : (
                  <>
                    <strong>
                      {weather ? weather.temperature_c.toFixed(1) : "—"}
                    </strong>
                    <span>°C</span>
                  </>
                )}
              </div>
              <div className="hero-weather-label">
                {demoMode
                  ? "SIMULATED temperature"
                  : weatherError
                    ? "Current conditions unavailable"
                    : "Current temperature"}
              </div>
            </div>
            <div className="hero-aside">
              <div className="hero-weather-icon">
                <CloudSun size={58} strokeWidth={1.25} aria-hidden="true" />
              </div>
              <div className="hero-aside-divider" />
              <div className="hero-coordinates">
                <span>LOCATION COORDINATES</span>
                <strong>
                  {coordinatesLabel(location.latitude, location.longitude)}
                </strong>
              </div>
              <div className="hero-note">
                <Activity size={14} aria-hidden="true" />
                {demoMode
                  ? "SIMULATED values only"
                  : freshness === "stale"
                    ? "Cached data · not live"
                    : "Selected area · not a flood prediction"}
              </div>
            </div>
          </section>

          <ReadinessSummary
            data={visibleDashboard}
            alerts={alerts}
            loading={dataLoading}
            demoMode={demoMode}
          />

          <div className="section-heading-row" id="local-weather">
            <div>
              <span className="eyebrow">OBSERVED CONDITIONS</span>
              <h2>Right now</h2>
            </div>
            <span className="section-context">
              {demoMode
                ? "SIMULATED values"
                : weather?.time
                  ? `Provider time · ${weatherUpdatedTime}`
                  : freshness === "stale"
                    ? "Cached observation · stale"
                    : "Live data unavailable"}
            </span>
          </div>

          <section className="metrics-grid" aria-label="Current weather metrics">
            <MetricCard
              label="Humidity"
              value={weather?.humidity_percent.toFixed(0) ?? "—"}
              unit="%"
              Icon={Droplets}
              detail={demoMode ? "SIMULATED relative humidity" : "Relative humidity"}
              loading={dataLoading}
              error={weatherError}
            />
            <MetricCard
              label="Precipitation"
              value={weather?.precipitation_mm.toFixed(1) ?? "—"}
              unit="mm"
              Icon={CloudRain}
              detail={demoMode ? "SIMULATED current hour" : "Current hourly amount"}
              loading={dataLoading}
              error={weatherError}
            />
            <MetricCard
              label="Wind speed"
              value={weather?.wind_speed_kmh.toFixed(1) ?? "—"}
              unit="km/h"
              Icon={Wind}
              detail={demoMode ? "SIMULATED near-surface wind" : "Near-surface wind"}
              loading={dataLoading}
              error={weatherError}
            />
            <MetricCard
              label="Cloud cover"
              value={weather?.cloud_cover_percent.toFixed(0) ?? "—"}
              unit="%"
              Icon={Cloud}
              detail={demoMode ? "SIMULATED cloud cover" : "Sky covered by clouds"}
              loading={dataLoading}
              error={weatherError}
            />
          </section>

          <section id="local-forecast" className="forecast-section">
            <HourlyForecast
              forecast={visibleDashboard?.hourly_forecast ?? []}
              loading={dataLoading}
            />
          </section>

          <section
            className="insights-grid"
            aria-label="Rainfall outlook and preparedness"
          >
            <PredictionCard
              prediction={visibleDashboard?.rainfall_estimate ?? null}
              loading={dataLoading}
              error={predictionError}
              emptyMessage={
                demoMode
                  ? "The demo does not run or modify the live ML model result."
                  : "No rainfall estimate was returned."
              }
              retryDisabled={refreshRemainingSeconds > 0 || dataLoading}
              retryLabel={
                refreshRemainingSeconds > 0
                  ? `Retry in ${refreshRemainingSeconds}s`
                  : "Retry request"
              }
              onRetry={refreshData}
            />
            <PreparednessCard />
          </section>

          <section
            className="preparedness-area"
            id="preparedness"
            aria-labelledby="preparedness-section-heading"
          >
            <div className="section-heading-row preparedness-section-heading">
              <div>
                <span className="eyebrow">ACTIONABLE CONTEXT</span>
                <h2 id="preparedness-section-heading">
                  Preparedness & active alerts
                </h2>
              </div>
            </div>
            <AlertFeed
              alerts={alerts}
              alertStatus={visibleDashboard?.alert_status ?? "unavailable"}
              demoMode={demoMode}
            />
          </section>

          <NotificationCenter alerts={alerts} demoMode={demoMode} />

          <LocationControls
            locations={locations}
            locationsLoading={locationsLoading}
            locationsError={locationsError}
            latitude={location.latitude}
            longitude={location.longitude}
            locationName={selectedLocationName}
            onSelectLocation={selectLocation}
            onSelectCoordinates={selectCoordinates}
          />

          <footer className="page-footer">
            <div className="footer-brand">
              <ShieldCheck size={15} aria-hidden="true" />
              Rainwise <span>·</span> Prepared, not alarmed.
            </div>
            <p>
              Forecast alerts are provisional and informational. Follow official
              local guidance; Rainwise does not issue flood warnings.
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}
