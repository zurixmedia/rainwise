import { AlertTriangle, ArrowUpRight, CloudRain, RefreshCw } from "lucide-react";
import type { PredictionResponse } from "@/lib/api";
import { formatWeatherTime } from "@/lib/format";

interface PredictionCardProps {
  prediction: PredictionResponse | null;
  loading: boolean;
  error: string | null;
  emptyMessage?: string;
  retryDisabled?: boolean;
  retryLabel?: string;
  onRetry: () => void;
}

export default function PredictionCard({
  prediction,
  loading,
  error,
  emptyMessage = "No rainfall estimate was returned.",
  retryDisabled = false,
  retryLabel = "Retry request",
  onRetry,
}: PredictionCardProps) {
  return (
    <section className="prediction-card" aria-labelledby="prediction-heading">
      <div className="prediction-header">
        <div className="section-icon section-icon-teal">
          <CloudRain size={18} aria-hidden="true" />
        </div>
        <div>
          <p className="eyebrow">MODEL OUTPUT</p>
          <h2 id="prediction-heading">Next 24 hours</h2>
        </div>
        <span className="experimental-pill">
          <span className="pill-dot" />
          Experimental
        </span>
      </div>

      {loading ? (
        <div className="prediction-loading" aria-label="Loading rainfall estimate">
          <div className="skeleton prediction-skeleton-number" />
          <div className="skeleton prediction-skeleton-caption" />
        </div>
      ) : error ? (
        <div className="inline-error" role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <div>
            <strong>Estimate unavailable</strong>
            <p>{error}</p>
            <button
              className="text-button"
              type="button"
              onClick={onRetry}
              disabled={retryDisabled}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {retryLabel}
            </button>
          </div>
        </div>
      ) : prediction ? (
        <>
          <div className="prediction-value">
            <strong>{prediction.predicted_rainfall_next_24h_mm.toFixed(2)}</strong>
            <span>{prediction.unit}</span>
          </div>
          <div className="prediction-caption">
            <span>Predicted rainfall total</span>
            <span className="prediction-model">
              {prediction.model}
              <ArrowUpRight size={13} aria-hidden="true" />
            </span>
          </div>
          <div className="prediction-issued">
            Issued {formatWeatherTime(prediction.issued_at)}
          </div>
        </>
      ) : (
        <div className="inline-error">
          <AlertTriangle size={17} aria-hidden="true" />
          <p>{emptyMessage}</p>
        </div>
      )}

      <div className="experimental-note">
        <AlertTriangle size={15} aria-hidden="true" />
        <p>
          Experimental estimate for preparedness context only. It is not a flood
          probability or a street-level forecast.
        </p>
      </div>
    </section>
  );
}
