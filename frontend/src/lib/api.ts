const configuredApiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL || "https://rainwise-y2bh.onrender.com";

export const API_BASE_URL = configuredApiBaseUrl.replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 100_000;

export interface Location {
  name: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
}

export interface WeatherResponse {
  latitude: number;
  longitude: number;
  time: string;
  temperature_c: number;
  humidity_percent: number;
  precipitation_mm: number;
  wind_speed_kmh: number;
  cloud_cover_percent: number;
}

export interface PredictionResponse {
  location: {
    latitude: number;
    longitude: number;
  };
  issued_at: string;
  predicted_rainfall_next_24h_mm: number;
  unit: string;
  model: string;
  status: string;
}

export interface HourlyForecast {
  time: string;
  precipitation_mm: number | null;
  precipitation_probability_percent: number | null;
  temperature_c: number | null;
  humidity_percent: number | null;
  wind_speed_kmh: number | null;
  cloud_cover_percent: number | null;
}

export interface RainfallAlert {
  id: string;
  type: string;
  severity: string;
  affected_area: {
    label: string;
    latitude: number;
    longitude: number;
  };
  expected_time_window: {
    start: string;
    end: string;
  } | null;
  evidence: {
    forecast_rainfall_6h_mm: number;
    maximum_precipitation_probability_percent: number | null;
  };
  source: string;
  source_url: string;
  issued_at: string;
  recommended_action: string;
  basis: string;
  status: string;
}

export interface ExposureContext {
  status: string;
  classification: string | null;
  selected_coordinates: {
    latitude: number;
    longitude: number;
  };
  geography: string;
  assessment_period: string;
  source: string;
  source_url: string;
  annual_outlook_url: string;
  message: string;
  historical_context: string;
}

export interface DashboardResponse {
  location: {
    latitude: number;
    longitude: number;
  };
  current_weather: WeatherResponse | null;
  hourly_forecast: HourlyForecast[];
  rainfall_estimate: PredictionResponse | null;
  freshness: {
    status: "fresh" | "stale" | "unavailable";
    fetched_at: string | null;
    provider: string;
  };
  exposure: ExposureContext;
  alerts: RainfallAlert[];
  alert_status: string;
  errors: {
    weather?: string;
    prediction?: string;
  };
}

export interface HealthResponse {
  status: string;
  model_loaded: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new Error(`The API returned an invalid ${field} value.`);
  }
  return value;
}

function requireNumber(value: unknown, field: string): number {
  if (!isFiniteNumber(value)) {
    throw new Error(`The API returned an invalid ${field} value.`);
  }
  return value;
}

function requireErrorMessage(value: unknown, field: string): string {
  const message = requireString(value, field);
  const trailingStatus = message.match(/\s+\(HTTP (\d{3})\)$/);
  if (
    trailingStatus &&
    message
      .slice(0, -trailingStatus[0].length)
      .includes(`HTTP ${trailingStatus[1]}`)
  ) {
    return message.slice(0, -trailingStatus[0].length);
  }
  return message;
}

function nullableNumber(value: unknown, field: string): number | null {
  return value === null ? null : requireNumber(value, field);
}

async function requestJson<T>(
  path: string,
  parse: (value: unknown) => T,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener("abort", onAbort, { once: true });
  }

  try {
    let response: Response;
    let body: string;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        signal: controller.signal,
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      body = await response.text();
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timedOut) {
        throw new Error(
          "The weather service is taking longer than expected. Please try again.",
        );
      }
      throw new Error(
        "Could not connect to the weather service. Check your connection and try again.",
      );
    }

    let payload: unknown;
    try {
      payload = body ? JSON.parse(body) : null;
    } catch {
      payload = body;
    }

    if (!response.ok) {
      const detail =
        isRecord(payload) && typeof payload.detail === "string"
          ? payload.detail
          : typeof payload === "string" && payload
            ? payload
            : "Please try again in a moment.";
      if (response.status === 502 && /\b429\b|too many requests/i.test(detail)) {
        throw new Error(
          "The upstream weather provider is rate-limiting requests (HTTP 429). Please try again shortly.",
        );
      }
      throw new Error(`Weather service error (${response.status}): ${detail}`);
    }

    return parse(payload);
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onAbort);
  }
}

function parseLocation(value: unknown): Location {
  if (!isRecord(value)) {
    throw new Error("The locations response contains an invalid entry.");
  }

  const latitude = requireNumber(value.latitude, "location latitude");
  const longitude = requireNumber(value.longitude, "location longitude");
  if (
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error("The locations response contains out-of-range coordinates.");
  }

  return {
    name: requireString(value.name, "location name"),
    state: requireString(value.state, "location state"),
    country: requireString(value.country, "location country"),
    latitude,
    longitude,
  };
}

function parseLocations(value: unknown): Location[] {
  if (!isRecord(value) || !Array.isArray(value.locations)) {
    throw new Error("The API returned an invalid locations response.");
  }
  return value.locations.map(parseLocation);
}

function parseWeather(value: unknown): WeatherResponse {
  if (!isRecord(value)) {
    throw new Error("The API returned an invalid weather response.");
  }

  return {
    latitude: requireNumber(value.latitude, "latitude"),
    longitude: requireNumber(value.longitude, "longitude"),
    time: requireString(value.time, "weather time"),
    temperature_c: requireNumber(value.temperature_c, "temperature"),
    humidity_percent: requireNumber(value.humidity_percent, "humidity"),
    precipitation_mm: requireNumber(value.precipitation_mm, "precipitation"),
    wind_speed_kmh: requireNumber(value.wind_speed_kmh, "wind speed"),
    cloud_cover_percent: requireNumber(
      value.cloud_cover_percent,
      "cloud cover",
    ),
  };
}

function parsePrediction(value: unknown): PredictionResponse {
  if (
    !isRecord(value) ||
    !isRecord(value.location) ||
    !isFiniteNumber(value.location.latitude) ||
    !isFiniteNumber(value.location.longitude)
  ) {
    throw new Error("The API returned an invalid rainfall estimate.");
  }

  return {
    location: {
      latitude: value.location.latitude,
      longitude: value.location.longitude,
    },
    issued_at: requireString(value.issued_at, "estimate issue time"),
    predicted_rainfall_next_24h_mm: requireNumber(
      value.predicted_rainfall_next_24h_mm,
      "24-hour rainfall estimate",
    ),
    unit: requireString(value.unit, "rainfall unit"),
    model: requireString(value.model, "model name"),
    status: requireString(value.status, "estimate status"),
  };
}

function parseHealth(value: unknown): HealthResponse {
  if (
    !isRecord(value) ||
    typeof value.status !== "string" ||
    typeof value.model_loaded !== "boolean"
  ) {
    throw new Error("The API returned an invalid health response.");
  }

  return { status: value.status, model_loaded: value.model_loaded };
}

function parseHourlyForecast(value: unknown): HourlyForecast {
  if (!isRecord(value)) {
    throw new Error("The API returned an invalid hourly forecast entry.");
  }
  return {
    time: requireString(value.time, "forecast time"),
    precipitation_mm: nullableNumber(value.precipitation_mm, "forecast rainfall"),
    precipitation_probability_percent: nullableNumber(
      value.precipitation_probability_percent,
      "rainfall probability",
    ),
    temperature_c: nullableNumber(value.temperature_c, "forecast temperature"),
    humidity_percent: nullableNumber(value.humidity_percent, "forecast humidity"),
    wind_speed_kmh: nullableNumber(value.wind_speed_kmh, "forecast wind speed"),
    cloud_cover_percent: nullableNumber(
      value.cloud_cover_percent,
      "forecast cloud cover",
    ),
  };
}

function parseRainfallAlert(value: unknown): RainfallAlert {
  if (
    !isRecord(value) ||
    !isRecord(value.affected_area) ||
    !isRecord(value.evidence)
  ) {
    throw new Error("The API returned an invalid rainfall alert.");
  }
  const expected = value.expected_time_window;
  let expectedTimeWindow: RainfallAlert["expected_time_window"] = null;
  if (expected !== null) {
    if (!isRecord(expected)) {
      throw new Error("The API returned an invalid alert time window.");
    }
    expectedTimeWindow = {
      start: requireString(expected.start, "alert window start"),
      end: requireString(expected.end, "alert window end"),
    };
  }
  return {
    id: requireString(value.id, "alert id"),
    type: requireString(value.type, "alert type"),
    severity: requireString(value.severity, "alert severity"),
    affected_area: {
      label: requireString(value.affected_area.label, "alert area"),
      latitude: requireNumber(value.affected_area.latitude, "alert latitude"),
      longitude: requireNumber(value.affected_area.longitude, "alert longitude"),
    },
    expected_time_window: expectedTimeWindow,
    evidence: {
      forecast_rainfall_6h_mm: requireNumber(
        value.evidence.forecast_rainfall_6h_mm,
        "alert rainfall evidence",
      ),
      maximum_precipitation_probability_percent: nullableNumber(
        value.evidence.maximum_precipitation_probability_percent,
        "alert rainfall probability",
      ),
    },
    source: requireString(value.source, "alert source"),
    source_url: requireString(value.source_url, "alert source URL"),
    issued_at: requireString(value.issued_at, "alert issue time"),
    recommended_action: requireString(
      value.recommended_action,
      "recommended action",
    ),
    basis: requireString(value.basis, "alert basis"),
    status: requireString(value.status, "alert status"),
  };
}

function parseExposureContext(value: unknown): ExposureContext {
  if (!isRecord(value) || !isRecord(value.selected_coordinates)) {
    throw new Error("The API returned an invalid exposure context.");
  }
  const classification =
    value.classification === null
      ? null
      : requireString(value.classification, "exposure classification");
  return {
    status: requireString(value.status, "exposure status"),
    classification,
    selected_coordinates: {
      latitude: requireNumber(
        value.selected_coordinates.latitude,
        "exposure latitude",
      ),
      longitude: requireNumber(
        value.selected_coordinates.longitude,
        "exposure longitude",
      ),
    },
    geography: requireString(value.geography, "exposure geography"),
    assessment_period: requireString(
      value.assessment_period,
      "exposure assessment period",
    ),
    source: requireString(value.source, "exposure source"),
    source_url: requireString(value.source_url, "exposure source URL"),
    annual_outlook_url: requireString(
      value.annual_outlook_url,
      "annual outlook URL",
    ),
    message: requireString(value.message, "exposure message"),
    historical_context: requireString(
      value.historical_context,
      "historical exposure context",
    ),
  };
}

function parseDashboard(value: unknown): DashboardResponse {
  if (
    !isRecord(value) ||
    !isRecord(value.location) ||
    !isRecord(value.freshness) ||
    !isRecord(value.errors) ||
    !Array.isArray(value.hourly_forecast) ||
    !Array.isArray(value.alerts)
  ) {
    throw new Error("The API returned an invalid dashboard response.");
  }
  const freshnessStatus = requireString(
    value.freshness.status,
    "data freshness status",
  );
  if (
    freshnessStatus !== "fresh" &&
    freshnessStatus !== "stale" &&
    freshnessStatus !== "unavailable"
  ) {
    throw new Error("The API returned an unknown data freshness status.");
  }
  const currentWeather =
    value.current_weather === null
      ? null
      : parseWeather(value.current_weather);
  const rainfallEstimate =
    value.rainfall_estimate === null
      ? null
      : parsePrediction(value.rainfall_estimate);
  const fetchedAt =
    value.freshness.fetched_at === null
      ? null
      : requireString(value.freshness.fetched_at, "data fetched time");
  const errors: DashboardResponse["errors"] = {};
  if (value.errors.weather !== undefined) {
    errors.weather = requireErrorMessage(value.errors.weather, "weather error");
  }
  if (value.errors.prediction !== undefined) {
    errors.prediction = requireErrorMessage(
      value.errors.prediction,
      "prediction error",
    );
  }
  return {
    location: {
      latitude: requireNumber(value.location.latitude, "dashboard latitude"),
      longitude: requireNumber(value.location.longitude, "dashboard longitude"),
    },
    current_weather: currentWeather,
    hourly_forecast: value.hourly_forecast.map(parseHourlyForecast),
    rainfall_estimate: rainfallEstimate,
    freshness: {
      status: freshnessStatus,
      fetched_at: fetchedAt,
      provider: requireString(value.freshness.provider, "weather provider"),
    },
    exposure: parseExposureContext(value.exposure),
    alerts: value.alerts.map(parseRainfallAlert),
    alert_status: requireString(value.alert_status, "alert status"),
    errors,
  };
}

function coordinateParams(latitude: number, longitude: number): URLSearchParams {
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error("Enter valid coordinates before requesting weather data.");
  }
  return new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
  });
}

export function getLocations(signal?: AbortSignal): Promise<Location[]> {
  return requestJson("/api/locations", parseLocations, signal);
}

export function getWeather(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<WeatherResponse> {
  const params = coordinateParams(latitude, longitude);
  return requestJson(`/api/weather?${params}`, parseWeather, signal);
}

export function getPrediction(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<PredictionResponse> {
  const params = coordinateParams(latitude, longitude);
  return requestJson(`/api/predictions?${params}`, parsePrediction, signal);
}

export function getDashboard(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<DashboardResponse> {
  const params = coordinateParams(latitude, longitude);
  return requestJson(`/api/dashboard?${params}`, parseDashboard, signal);
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson("/api/health", parseHealth, signal);
}
