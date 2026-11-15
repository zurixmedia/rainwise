import { CloudRain, Droplets } from "lucide-react";
import type { HourlyForecast as HourlyForecastEntry } from "@/lib/api";
import { formatWeatherTime } from "@/lib/format";

interface HourlyForecastProps {
  forecast: HourlyForecastEntry[];
  loading: boolean;
}

export default function HourlyForecast({
  forecast,
  loading,
}: HourlyForecastProps) {
  const maximumRainfall = Math.max(
    1,
    ...forecast.map((entry) => entry.precipitation_mm ?? 0),
  );

  return (
    <section className="hourly-card" aria-labelledby="hourly-heading">
      <div className="early-warning-heading">
        <div>
          <p className="eyebrow">LOCAL CONDITIONS</p>
          <h2 id="hourly-heading">Hourly rainfall outlook</h2>
        </div>
        <span className="forecast-source">Next 24 hours · mm / probability</span>
      </div>

      {loading ? (
        <div className="hourly-loading" aria-label="Loading hourly forecast">
          {[0, 1, 2, 3].map((item) => (
            <div className="skeleton hourly-skeleton" key={item} />
          ))}
        </div>
      ) : forecast.length === 0 ? (
        <p className="empty-state">
          Hourly forecast data is unavailable for this request.
        </p>
      ) : (
        <div className="hourly-table-wrap">
          <table className="hourly-table">
            <caption className="sr-only">
              Hourly rainfall, precipitation probability, temperature, humidity
              and wind forecast
            </caption>
            <thead>
              <tr>
                <th scope="col">Local time</th>
                <th scope="col">Rainfall</th>
                <th scope="col">Probability</th>
                <th scope="col">Temp.</th>
                <th scope="col">Humidity</th>
                <th scope="col">Wind</th>
              </tr>
            </thead>
            <tbody>
              {forecast.map((hour) => {
                const rainfall = hour.precipitation_mm ?? 0;
                const barWidth =
                  rainfall > 0
                    ? Math.max(5, (rainfall / maximumRainfall) * 100)
                    : 0;
                return (
                  <tr key={hour.time}>
                    <th scope="row">{formatWeatherTime(hour.time)}</th>
                    <td>
                      <span className="rainfall-value">
                        <CloudRain size={13} aria-hidden="true" />
                        {hour.precipitation_mm === null
                          ? "—"
                          : `${hour.precipitation_mm.toFixed(1)} mm`}
                      </span>
                      <span className="rainfall-meter" aria-hidden="true">
                        <span style={{ width: `${barWidth}%` }} />
                      </span>
                    </td>
                    <td>
                      {hour.precipitation_probability_percent === null
                        ? "—"
                        : `${Math.round(
                            hour.precipitation_probability_percent,
                          )}%`}
                    </td>
                    <td>
                      {hour.temperature_c === null
                        ? "—"
                        : `${hour.temperature_c.toFixed(1)}°`}
                    </td>
                    <td>
                      <span className="forecast-small-metric">
                        <Droplets size={12} aria-hidden="true" />
                        {hour.humidity_percent === null
                          ? "—"
                          : `${Math.round(hour.humidity_percent)}%`}
                      </span>
                    </td>
                    <td>
                      {hour.wind_speed_kmh === null
                        ? "—"
                        : `${hour.wind_speed_kmh.toFixed(1)} km/h`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="forecast-footnote">
        Forecast values are provider estimates, not official warnings. Probability
        is the chance of precipitation, not a flood probability.
      </p>
    </section>
  );
}
