export function formatWeatherTime(value: string): string {
  const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  const hasSeconds = /T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value);
  const localTime = hasSeconds ? value : `${value}:00`;
  const date = new Date(hasTimezone ? value : `${localTime}+01:00`);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-NG", {
    hour: "numeric",
    minute: "2-digit",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lagos",
  }).format(date);
}

export function coordinatesLabel(latitude: number, longitude: number): string {
  return `${Math.abs(latitude).toFixed(3)}°${latitude < 0 ? "S" : "N"}, ${Math.abs(
    longitude,
  ).toFixed(3)}°${longitude < 0 ? "W" : "E"}`;
}
