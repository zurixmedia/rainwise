import type {
  DashboardResponse,
  Location,
  RainfallAlert,
} from "@/lib/api";

function beninTime(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

export function createDemoDashboard(location: Location): DashboardResponse {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const hourlyForecast = Array.from({ length: 24 }, (_, index) => {
    const time = new Date(now.getTime() + index * 60 * 60 * 1000);
    const simulatedRain =
      index >= 4 && index < 10 ? 8 + (index % 2) * 2 : index === 10 ? 4 : 0;
    return {
      time: beninTime(time),
      precipitation_mm: simulatedRain,
      precipitation_probability_percent:
        index >= 3 && index < 11 ? 85 : index < 14 ? 35 : 10,
      temperature_c: index >= 4 && index < 10 ? 27 : 30,
      humidity_percent: index >= 4 && index < 10 ? 89 : 68,
      wind_speed_kmh: index >= 4 && index < 10 ? 18 : 8,
      cloud_cover_percent: index >= 3 && index < 11 ? 95 : 45,
    };
  });
  const start = hourlyForecast[4].time;
  const end = hourlyForecast[10].time;
  const alert: RainfallAlert = {
    id: `demo-heavy-rain-${location.latitude}-${location.longitude}`,
    type: "heavy_rainfall_advisory",
    severity: "advisory",
    affected_area: {
      label: `${location.name} (SIMULATED)`,
      latitude: location.latitude,
      longitude: location.longitude,
    },
    expected_time_window: { start, end },
    evidence: {
      forecast_rainfall_6h_mm: 54,
      maximum_precipitation_probability_percent: 85,
    },
    source: "SIMULATED demo forecast",
    source_url: "",
    issued_at: beninTime(new Date()),
    recommended_action:
      "DEMO ONLY: Review local official guidance, keep essentials accessible, and avoid floodwater.",
    basis: "SIMULATED data; not a real alert or warning.",
    status: "simulated",
  };

  return {
    location: {
      latitude: location.latitude,
      longitude: location.longitude,
    },
    current_weather: {
      latitude: location.latitude,
      longitude: location.longitude,
      time: beninTime(now),
      temperature_c: 30.8,
      humidity_percent: 68,
      precipitation_mm: 0.2,
      wind_speed_kmh: 8.4,
      cloud_cover_percent: 45,
    },
    hourly_forecast: hourlyForecast,
    rainfall_estimate: null,
    freshness: {
      status: "unavailable",
      fetched_at: null,
      provider: "SIMULATED demo scenario",
    },
    exposure: {
      status: "unavailable",
      classification: null,
      selected_coordinates: {
        latitude: location.latitude,
        longitude: location.longitude,
      },
      geography: "Exposure is not simulated.",
      assessment_period: "Not available in demo mode.",
      source: "",
      source_url: "",
      annual_outlook_url: "",
      message: "Exposure data is not simulated or inferred in demo mode.",
      historical_context: "",
    },
    alerts: [alert],
    alert_status: "simulated",
    errors: {},
  };
}
