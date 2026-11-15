import type { LucideIcon } from "lucide-react";
import { AlertCircle, LoaderCircle } from "lucide-react";

interface MetricCardProps {
  label: string;
  value: string;
  unit: string;
  Icon: LucideIcon;
  detail: string;
  loading: boolean;
  error?: string | null;
}

export default function MetricCard({
  label,
  value,
  unit,
  Icon,
  detail,
  loading,
  error,
}: MetricCardProps) {
  return (
    <article className="metric-card">
      <div className="metric-card-top">
        <span className="metric-icon">
          <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
        </span>
        {loading ? (
          <LoaderCircle
            className="loading-icon"
            size={15}
            aria-label="Loading"
          />
        ) : error ? (
          <AlertCircle
            className="muted-alert"
            size={15}
            aria-label="Data unavailable"
          />
        ) : null}
      </div>
      <p className="metric-label">{label}</p>
      {loading ? (
        <div className="skeleton metric-skeleton" aria-label={`Loading ${label}`} />
      ) : (
        <div className="metric-value-row">
          <strong>{error ? "—" : value}</strong>
          <span>{error ? "" : unit}</span>
        </div>
      )}
      <p className={`metric-detail${error ? " metric-error" : ""}`}>
        {error ? "Temporarily unavailable" : detail}
      </p>
    </article>
  );
}
