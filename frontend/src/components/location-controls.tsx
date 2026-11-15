"use client";

import { type FormEvent, useState } from "react";
import { Crosshair, MapPin, Search, LoaderCircle } from "lucide-react";
import type { Location } from "@/lib/api";
import { coordinatesLabel } from "@/lib/format";

interface LocationControlsProps {
  locations: Location[];
  locationsLoading: boolean;
  locationsError: string | null;
  latitude: number;
  longitude: number;
  locationName: string;
  onSelectLocation: (location: Location) => void;
  onSelectCoordinates: (latitude: number, longitude: number) => void;
}

export default function LocationControls({
  locations,
  locationsLoading,
  locationsError,
  latitude,
  longitude,
  locationName,
  onSelectLocation,
  onSelectCoordinates,
}: LocationControlsProps) {
  const [latitudeInput, setLatitudeInput] = useState(String(latitude));
  const [longitudeInput, setLongitudeInput] = useState(String(longitude));
  const [geoLoading, setGeoLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);

  function showMessage(text: string, isError = false) {
    setMessage(text);
    setMessageIsError(isError);
  }

  function handleLocationChange(value: string) {
    const selected = locations.find(
      (location) =>
        `${location.latitude},${location.longitude}` === value,
    );
    if (selected) {
      onSelectLocation(selected);
      setLatitudeInput(String(selected.latitude));
      setLongitudeInput(String(selected.longitude));
      showMessage("");
    }
  }

  function handleCoordinateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedLatitude = latitudeInput.trim();
    const trimmedLongitude = longitudeInput.trim();
    const nextLatitude = Number(trimmedLatitude);
    const nextLongitude = Number(trimmedLongitude);

    if (
      !trimmedLatitude ||
      !trimmedLongitude ||
      !Number.isFinite(nextLatitude) ||
      !Number.isFinite(nextLongitude) ||
      nextLatitude < -90 ||
      nextLatitude > 90 ||
      nextLongitude < -180 ||
      nextLongitude > 180
    ) {
      showMessage(
        "Enter a valid latitude (−90 to 90) and longitude (−180 to 180).",
        true,
      );
      return;
    }

    onSelectCoordinates(nextLatitude, nextLongitude);
    showMessage("Coordinates updated. Fetching local conditions.");
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      showMessage("This browser does not support location access.", true);
      return;
    }

    setGeoLoading(true);
    showMessage("Requesting your device location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setGeoLoading(false);
        setLatitudeInput(String(Number(coords.latitude.toFixed(5))));
        setLongitudeInput(String(Number(coords.longitude.toFixed(5))));
        onSelectCoordinates(coords.latitude, coords.longitude);
        showMessage("Using your device coordinates.");
      },
      (error) => {
        setGeoLoading(false);
        const explanation =
          error.code === error.PERMISSION_DENIED
            ? "Location access was denied. You can enter coordinates instead."
            : error.code === error.TIMEOUT
              ? "Location lookup timed out. Please try again or enter coordinates."
              : "Your location could not be determined. Try entering coordinates.";
        showMessage(explanation, true);
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  const selectedLocationValue = locations.some(
    (location) =>
      location.latitude === latitude && location.longitude === longitude,
  )
    ? `${latitude},${longitude}`
    : "";

  return (
    <section className="location-panel" aria-labelledby="location-heading">
      <div className="location-panel-title">
        <div className="section-icon">
          <MapPin size={17} aria-hidden="true" />
        </div>
        <div>
          <h2 id="location-heading">Your location</h2>
          <p>Weather updates for the coordinates you choose</p>
        </div>
      </div>

      <div className="location-current">
        <div>
          <span className="eyebrow">SELECTED AREA</span>
          <strong>{locationName}</strong>
          <span className="coordinates">
            {coordinatesLabel(latitude, longitude)}
          </span>
        </div>
        <button
          className="button button-secondary location-button"
          type="button"
          onClick={useCurrentLocation}
          disabled={geoLoading}
        >
          {geoLoading ? (
            <LoaderCircle className="loading-icon" size={16} aria-hidden="true" />
          ) : (
            <Crosshair size={16} aria-hidden="true" />
          )}
          <span>{geoLoading ? "Locating…" : "Use my location"}</span>
        </button>
      </div>

      <div className="location-edit-grid">
        <label className="field-label" htmlFor="saved-location">
          Available locations
          <span className="select-wrap">
            <select
              id="saved-location"
              value={selectedLocationValue}
              onChange={(event) => handleLocationChange(event.target.value)}
              disabled={locationsLoading || locations.length === 0}
            >
              <option value="" disabled>
                {locationsLoading
                  ? "Loading available locations…"
                  : locations.length === 0
                    ? "No saved locations available"
                    : "Choose an available location"}
              </option>
              {locations.length === 0 ? (
                null
              ) : (
                locations.map((location) => (
                  <option
                    key={`${location.latitude},${location.longitude}`}
                    value={`${location.latitude},${location.longitude}`}
                  >
                    {location.name}, {location.state}
                  </option>
                ))
              )}
            </select>
            {locationsLoading && (
              <LoaderCircle
                className="select-loading loading-icon"
                size={15}
                aria-label="Loading saved locations"
              />
            )}
          </span>
          {locationsError && (
            <span className="location-source-error" role="status">
              Saved locations are unavailable. Enter coordinates below instead.
            </span>
          )}
        </label>

        <form className="coordinate-form" onSubmit={handleCoordinateSubmit}>
          <label className="field-label" htmlFor="latitude">
            Latitude
            <input
              id="latitude"
              inputMode="decimal"
              type="number"
              min="-90"
              max="90"
              step="any"
              value={latitudeInput}
              onChange={(event) => setLatitudeInput(event.target.value)}
              placeholder="6.335"
            />
          </label>
          <label className="field-label" htmlFor="longitude">
            Longitude
            <input
              id="longitude"
              inputMode="decimal"
              type="number"
              min="-180"
              max="180"
              step="any"
              value={longitudeInput}
              onChange={(event) => setLongitudeInput(event.target.value)}
              placeholder="5.6037"
            />
          </label>
          <button className="button button-primary coordinate-submit" type="submit">
            <Search size={15} aria-hidden="true" />
            <span>Update</span>
          </button>
        </form>
      </div>

      {message && (
        <p
          className={`location-message${messageIsError ? " error-text" : ""}`}
          role={messageIsError ? "alert" : "status"}
        >
          {message}
        </p>
      )}
      <p className="location-note">
        Search by coordinates or use a location returned by the Rainwise API.
      </p>
    </section>
  );
}
