import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  MapPinned,
  ShieldAlert,
} from "lucide-react";
import type {
  DashboardResponse,
  RainfallAlert,
} from "@/lib/api";
import { formatWeatherTime } from "@/lib/format";

interface ReadinessSummaryProps {
  data: DashboardResponse | null;
  alerts: RainfallAlert[];
  loading: boolean;
  demoMode: boolean;
}

export function ReadinessSummary({
  data,
  alerts,
  loading,
  demoMode,
}: ReadinessSummaryProps) {
  const stale = !demoMode && data?.freshness.status === "stale";
  const unavailable =
    !loading && !demoMode && (!data || data.freshness.status === "unavailable");
  const leadAlert = alerts[0];
  const summary = loading
    ? "Waiting for the selected area's current conditions and hourly forecast."
    : stale
      ? "Cached weather is shown as stale. New rainfall alerts are suppressed until fresh forecast data is available."
      : unavailable
        ? "Weather and forecast data are unavailable. No current alert assessment can be made."
        : leadAlert
          ? "A provisional rainfall advisory is based on the hourly forecast. Follow local official guidance."
          : "No provisional rainfall alert is active from the available hourly forecast. Continue to follow official guidance.";

  return (
    <section className="readiness-summary" aria-labelledby="readiness-heading">
      <div className="readiness-summary-main">
        <div className="readiness-summary-title">
          <span className={`readiness-symbol${leadAlert ? " has-alert" : ""}`}>
            {leadAlert ? (
              <ShieldAlert size={18} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={18} aria-hidden="true" />
            )}
          </span>
          <div>
            <p className="eyebrow">PREPAREDNESS STATUS</p>
            <h2 id="readiness-heading">
              {loading
                ? "Updating conditions"
                : unavailable
                  ? "Data unavailable"
                  : stale
                    ? "Fresh data needed"
                    : leadAlert
                      ? "Stay weather-aware"
                      : "No active rainfall alert"}
            </h2>
          </div>
        </div>
        <p>{summary}</p>
        <div className="readiness-tags">
          <span>
            {alerts.length} {alerts.length === 1 ? "active advisory" : "active advisories"}
          </span>
          <span>
            {demoMode ? "SIMULATED scenario" : stale ? "Stale data" : data?.freshness.status === "fresh" ? "Recent provider data" : "Data unavailable"}
          </span>
        </div>
      </div>
      <div className="exposure-context">
        <div className="exposure-context-heading">
          <MapPinned size={16} aria-hidden="true" />
          <strong>Area exposure context</strong>
        </div>
        <span className="exposure-unavailable">Not available</span>
        <p>
          {demoMode
            ? "Exposure data is not simulated or inferred in demo mode."
            : data?.exposure.message ??
              "Verified local exposure data is unavailable until a source classification can be reliably imported."}
        </p>
        {!demoMode && data?.exposure.source_url && (
          <a
            className="source-link"
            href={data.exposure.source_url}
            target="_blank"
            rel="noreferrer"
          >
            NIHSA source
            <ArrowUpRight size={12} aria-hidden="true" />
          </a>
        )}
        {!demoMode && data?.exposure.historical_context && (
          <small>{data.exposure.historical_context}</small>
        )}
      </div>
    </section>
  );
}

interface AlertFeedProps {
  alerts: RainfallAlert[];
  alertStatus: string;
  demoMode: boolean;
}

function alertTitle(alert: RainfallAlert): string {
  if (alert.type === "heavy_rainfall_advisory") return "Heavy rainfall advisory";
  if (alert.type === "rainfall_watch") return "Rainfall watch";
  return alert.type.replaceAll("_", " ");
}

export function AlertFeed({ alerts, alertStatus, demoMode }: AlertFeedProps) {
  return (
    <section className="alert-feed-card" aria-labelledby="alert-feed-heading">
      <div className="early-warning-heading">
        <div>
          <p className="eyebrow">FORECAST-BASED ADVISORIES</p>
          <h2 id="alert-feed-heading">Active rainfall alerts</h2>
        </div>
        <span className={`alert-count${alerts.length ? " has-alert" : ""}`}>
          {alerts.length}
        </span>
      </div>
      {alerts.length === 0 ? (
        <div className="empty-alert-state">
          <CheckCircle2 size={17} aria-hidden="true" />
          <p>
            {alertStatus === "suppressed_stale_data"
              ? "Alerts are suppressed because cached data is stale."
              : alertStatus === "unavailable"
                ? "No alert assessment is available without a usable hourly forecast."
                : "No provisional rainfall advisory is active for this forecast window. This does not indicate zero flood risk."}
          </p>
        </div>
      ) : (
        <div className="alert-feed-list">
          {alerts.map((alert) => (
            <article
              className={`rain-alert-card${alert.severity === "advisory" ? " is-advisory" : ""}`}
              key={alert.id}
            >
              <div className="rain-alert-header">
                <span className="alert-type-icon">
                  <AlertTriangle size={16} aria-hidden="true" />
                </span>
                <div>
                  <strong>{alertTitle(alert)}</strong>
                  <span>{alert.affected_area.label}</span>
                </div>
                <span className="provisional-tag">
                  {demoMode ? "SIMULATED" : alert.status}
                </span>
              </div>
              <p className="alert-evidence">
                Forecast rainfall:{" "}
                <strong>
                  {alert.evidence.forecast_rainfall_6h_mm.toFixed(1)} mm / 6 h
                </strong>
                {alert.evidence.maximum_precipitation_probability_percent !==
                  null &&
                  ` · precipitation probability up to ${Math.round(
                    alert.evidence.maximum_precipitation_probability_percent,
                  )}%`}
              </p>
              {alert.expected_time_window && (
                <p className="alert-window">
                  Expected{" "}
                  {formatWeatherTime(alert.expected_time_window.start)} –{" "}
                  {formatWeatherTime(alert.expected_time_window.end)}
                </p>
              )}
              <p className="alert-action">{alert.recommended_action}</p>
              <div className="alert-provenance">
                <span>{alert.source}</span>
                <span>{alert.basis}</span>
              </div>
              {!demoMode && alert.source_url && (
                <a
                  className="source-link"
                  href={alert.source_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Forecast source
                  <ArrowUpRight size={12} aria-hidden="true" />
                </a>
              )}
            </article>
          ))}
        </div>
      )}
      <p className="alert-disclaimer">
        These provisional rainfall advisories are not verified flood predictions
        or official warnings. No alert is generated from the ML 24-hour total alone.
      </p>
    </section>
  );
}

