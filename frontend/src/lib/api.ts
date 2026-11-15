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

export function getLocations(signal?: AbortSignal): Promise<Location[]> {
  return requestJson("/api/locations", parseLocations, signal);
}

export function getWeather(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<WeatherResponse> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
  });
  return requestJson(`/api/weather?${params}`, parseWeather, signal);
}

export function getPrediction(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<PredictionResponse> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
  });
  return requestJson(`/api/predictions?${params}`, parsePrediction, signal);
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson("/api/health", parseHealth, signal);
}
