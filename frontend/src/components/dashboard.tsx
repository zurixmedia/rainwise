"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CloudSun,
  CloudRain,
  Droplets,
  RefreshCw,
  ShieldCheck,
  Wind,
  Cloud,
} from "lucide-react";
import LocationControls from "@/components/location-controls";
import MetricCard from "@/components/metric-card";
import PredictionCard from "@/components/prediction-card";
import PreparednessCard from "@/components/preparedness-card";
import Sidebar from "@/components/sidebar";
import {
  getHealth,
  getLocations,
  getPrediction,
  getWeather,
  type HealthResponse,
  type Location,
  type PredictionResponse,
  type WeatherResponse,
} from "@/lib/api";
import { coordinatesLabel, formatWeatherTime } from "@/lib/format";

const DEFAULT_LOCATION: Location = {
  name: "Benin City",
  state: "Edo",
  country: "Nigeria",
  latitude: 6.335,
  longitude: 5.6037,
};

interface ConditionsState {
  weather: WeatherResponse | null;
  prediction: PredictionResponse | null;
  weatherError: string | null;
  predictionError: string | null;
  weatherLoading: boolean;
  predictionLoading: boolean;
}

const initialConditions: ConditionsState = {
  weather: null,
  prediction: null,
  weatherError: null,
  predictionError: null,
  weatherLoading: true,
  predictionLoading: true,
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please retry.";
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export default function Dashboard() {
  const [location, setLocation] = useState<Location>(DEFAULT_LOCATION);
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [conditions, setConditions] = useState<ConditionsState>(initialConditions);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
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
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setHealthLoading(true);
    getHealth(controller.signal)
      .then((response) => {
        setHealth(response);
        setHealthError(null);
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) {
          setHealth(null);
          setHealthError(errorMessage(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setHealthLoading(false);
      });
    return () => controller.abort();
  }, [retryCount]);

  useEffect(() => {
    const controller = new AbortController();
    setConditions({
      weather: null,
      prediction: null,
      weatherError: null,
      predictionError: null,
      weatherLoading: true,
      predictionLoading: true,
    });

    getWeather(location.latitude, location.longitude, controller.signal).then(
      (weather) => {
        if (controller.signal.aborted) return;
        setConditions((current) => ({
          ...current,
          weather,
          weatherError: null,
          weatherLoading: false,
        }));
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setConditions((current) => ({
          ...current,
          weather: null,
          weatherError: errorMessage(error),
          weatherLoading: false,
        }));
      },
    );

    getPrediction(
      location.latitude,
      location.longitude,
      controller.signal,
    ).then(
      (prediction) => {
        if (controller.signal.aborted) return;
        setConditions((current) => ({
          ...current,
          prediction,
          predictionError: null,
          predictionLoading: false,
        }));
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setConditions((current) => ({
          ...current,
          prediction: null,
          predictionError: errorMessage(error),
          predictionLoading: false,
        }));
      },
    );

    return () => controller.abort();
  }, [location.latitude, location.longitude, retryCount]);

  const selectLocation = useCallback((nextLocation: Location) => {
    setLocation(nextLocation);
  }, []);

  const selectCoordinates = useCallback(
    (latitude: number, longitude: number) => {
      const savedLocation = locations.find(
        (item) => item.latitude === latitude && item.longitude === longitude,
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

  const updatedTime = conditions.weather
    ? formatWeatherTime(conditions.weather.time)
    : null;
  const anyDataError = conditions.weatherError || conditions.predictionError;
  const serviceIsHealthy =
    health?.status.toLowerCase() === "healthy" && health.model_loaded;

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
            <strong>Overview</strong>
          </div>
          <div className="topbar-right">
            <span className="timezone-label">WEST AFRICA TIME</span>
            <span
              className={`api-status${serviceIsHealthy ? " is-online" : ""}${
                healthError ? " is-offline" : ""
              }`}
              role="status"
            >
              <span className="status-dot" />
              {healthLoading
                ? "Connecting"
                : serviceIsHealthy
                  ? "API online"
                  : healthError
                    ? "API unavailable"
                    : health?.model_loaded
                      ? "API ready"
                      : "Model unavailable"}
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
        </nav>

        <div className="dashboard-content">
          <section className="page-heading">
            <div>
              <div className="heading-kicker">
                <span className="kicker-line" />
                LOCAL CLIMATE BRIEFING
              </div>
              <h1>Weather, with a little more <em>foresight.</em></h1>
              <p>
                A clearer view of local conditions to support everyday
                preparedness.
              </p>
            </div>
            <button
              className="button button-secondary refresh-button"
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              disabled={conditions.weatherLoading || conditions.predictionLoading}
            >
              <RefreshCw
                size={15}
                className={
                  conditions.weatherLoading || conditions.predictionLoading
                    ? "loading-icon"
                    : ""
                }
                aria-hidden="true"
              />
              <span>Refresh data</span>
            </button>
          </section>

          {anyDataError && (
            <div className="service-error-banner" role="status">
              <AlertCircle size={17} aria-hidden="true" />
              <div className="service-error-copy">
                <strong>Some live data is unavailable.</strong>
                {conditions.weatherError && (
                  <span>Current conditions: {conditions.weatherError}</span>
                )}
                {conditions.predictionError && (
                  <span>Rainfall estimate: {conditions.predictionError}</span>
                )}
              </div>
              <button
                className="text-button banner-retry"
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
              >
                Retry
              </button>
            </div>
          )}

          <section
            className="weather-hero"
            aria-labelledby="weather-heading"
          >
            <div className="hero-glow" aria-hidden="true" />
            <div className="hero-main">
              <div className="hero-location-line">
                <span className="hero-live-dot" />
                LIVE CONDITIONS
                <span className="hero-divider">·</span>
                {updatedTime ? `Updated ${updatedTime}` : "Awaiting latest observation"}
              </div>
              <div className="hero-location">
                <h2 id="weather-heading">{location.name}</h2>
                <span>{location.state}{location.country ? `, ${location.country}` : ""}</span>
              </div>
              <div className="hero-temperature">
                {conditions.weatherLoading ? (
                  <div
                    className="skeleton temperature-skeleton"
                    aria-label="Loading temperature"
                  />
                ) : (
                  <>
                    <strong>
                      {conditions.weather
                        ? conditions.weather.temperature_c.toFixed(1)
                        : "—"}
                    </strong>
                    <span>°C</span>
                  </>
                )}
              </div>
              <div className="hero-weather-label">
                {conditions.weatherError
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
                Data for your selected area
              </div>
            </div>
          </section>

          <div className="section-heading-row" id="local-weather">
            <div>
              <span className="eyebrow">OBSERVED CONDITIONS</span>
              <h2>Right now</h2>
            </div>
            <span className="section-context">
              {conditions.weather?.time
                ? `Observation · ${formatWeatherTime(conditions.weather.time)}`
                : "Live data"}
            </span>
          </div>

          <section className="metrics-grid" aria-label="Current weather metrics">
            <MetricCard
              label="Humidity"
              value={conditions.weather?.humidity_percent.toFixed(0) ?? "—"}
              unit="%"
              Icon={Droplets}
              detail="Relative humidity"
              loading={conditions.weatherLoading}
              error={conditions.weatherError}
            />
            <MetricCard
              label="Precipitation"
              value={conditions.weather?.precipitation_mm.toFixed(1) ?? "—"}
              unit="mm"
              Icon={CloudRain}
              detail="Current hourly amount"
              loading={conditions.weatherLoading}
              error={conditions.weatherError}
            />
            <MetricCard
              label="Wind speed"
              value={conditions.weather?.wind_speed_kmh.toFixed(1) ?? "—"}
              unit="km/h"
              Icon={Wind}
              detail="Near-surface wind"
              loading={conditions.weatherLoading}
              error={conditions.weatherError}
            />
            <MetricCard
              label="Cloud cover"
              value={conditions.weather?.cloud_cover_percent.toFixed(0) ?? "—"}
              unit="%"
              Icon={Cloud}
              detail="Sky covered by clouds"
              loading={conditions.weatherLoading}
              error={conditions.weatherError}
            />
          </section>

          <section className="insights-grid" aria-label="Rainfall outlook and preparedness">
            <PredictionCard
              prediction={conditions.prediction}
              loading={conditions.predictionLoading}
              error={conditions.predictionError}
              onRetry={() => setRetryCount((count) => count + 1)}
            />
            <PreparednessCard />
          </section>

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
              Weather data and model estimates are informational. Follow official
              local guidance.
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}
