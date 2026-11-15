"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing, CircleAlert } from "lucide-react";
import type { RainfallAlert } from "@/lib/api";
import { formatWeatherTime } from "@/lib/format";

const HISTORY_KEY = "rainwise-alert-history-v1";

interface NotificationCenterProps {
  alerts: RainfallAlert[];
  demoMode: boolean;
}

function isStoredAlert(value: unknown): value is RainfallAlert {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "type" in value &&
    typeof value.type === "string" &&
    "issued_at" in value &&
    typeof value.issued_at === "string" &&
    "recommended_action" in value &&
    typeof value.recommended_action === "string"
  );
}

export default function NotificationCenter({
  alerts,
  demoMode,
}: NotificationCenterProps) {
  const [history, setHistory] = useState<RainfallAlert[]>([]);
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [initialized, setInitialized] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if ("Notification" in window) {
      setPermission(Notification.permission);
    } else {
      setPermission("unsupported");
    }

    try {
      const saved = window.localStorage.getItem(HISTORY_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setHistory(parsed.filter(isStoredAlert).slice(0, 30));
        } else {
          setMessage("Saved alert history could not be read.");
        }
      }
    } catch {
      setMessage("Alert history storage is unavailable in this browser.");
    } finally {
      setInitialized(true);
    }
  }, []);

  useEffect(() => {
    if (!initialized || demoMode || alerts.length === 0) return;
    const newAlerts = alerts.filter(
      (alert) => !history.some((saved) => saved.id === alert.id),
    );
    if (!newAlerts.length) return;

    setHistory((previous) => [...newAlerts, ...previous].slice(0, 30));
    if (permission === "granted" && "Notification" in window) {
      for (const alert of newAlerts) {
        try {
          new Notification(
            alert.type === "heavy_rainfall_advisory"
              ? "Rainwise · Heavy rainfall advisory"
              : "Rainwise · Rainfall watch",
            {
              body: `${alert.affected_area.label}: ${alert.evidence.forecast_rainfall_6h_mm.toFixed(1)} mm forecast over 6 hours.`,
              tag: `rainwise-${alert.id}`,
            },
          );
        } catch {
          setMessage(
            "The browser could not display a notification; the in-app alert remains available.",
          );
        }
      }
    }
  }, [alerts, demoMode, history, initialized, permission]);

  useEffect(() => {
    if (!initialized || demoMode) return;
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      setMessage("Alert history could not be saved in this browser.");
    }
  }, [demoMode, history, initialized]);

  async function enableNotifications() {
    if (!("Notification" in window)) {
      setPermission("unsupported");
      return;
    }
    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);
      setMessage(
        nextPermission === "granted"
          ? "Browser notifications enabled for new live advisories."
          : "Browser notification permission was not granted.",
      );
    } catch {
      setMessage("The browser could not request notification permission.");
    }
  }

  const recentAlerts = demoMode ? alerts : history.slice(0, 6);

  return (
    <section
      className="notification-center"
      id="notifications"
      aria-labelledby="notifications-heading"
    >
      <div className="notification-center-header">
        <div className="early-warning-heading">
          <div>
            <p className="eyebrow">IN-APP ALERT HISTORY</p>
            <h2 id="notifications-heading">Notifications</h2>
          </div>
          <span className="section-icon section-icon-teal">
            <BellRing size={16} aria-hidden="true" />
          </span>
        </div>
        {!demoMode && permission === "default" && (
          <button
            className="button button-secondary notification-permission-button"
            type="button"
            onClick={enableNotifications}
          >
            <Bell size={14} aria-hidden="true" />
            Enable browser notifications
          </button>
        )}
        {!demoMode && permission === "granted" && (
          <span className="permission-status">Browser notifications enabled</span>
        )}
        {!demoMode && permission === "denied" && (
          <span className="permission-status">Blocked in browser settings</span>
        )}
        {permission === "unsupported" && (
          <span className="permission-status">Browser notifications unsupported</span>
        )}
      </div>

      {demoMode && (
        <p className="demo-notification-note">
          <CircleAlert size={15} aria-hidden="true" />
          Demo alerts are simulated, shown in-app only, and never sent as browser
          notifications.
        </p>
      )}
      {message && (
        <p className="notification-message" role="status">
          {message}
        </p>
      )}
      {recentAlerts.length === 0 ? (
        <p className="empty-state">
          New rainfall advisories will appear here. This centre does not provide
          background push notifications.
        </p>
      ) : (
        <ul className="notification-list">
          {recentAlerts.map((alert) => (
            <li className="notification-item" key={alert.id}>
              <span className="notification-indicator" />
              <div>
                <strong>
                  {alert.type === "heavy_rainfall_advisory"
                    ? "Heavy rainfall advisory"
                    : "Rainfall watch"}
                  {demoMode ? " · SIMULATED" : ""}
                </strong>
                <span>{alert.affected_area.label}</span>
                <small>
                  {alert.issued_at ? formatWeatherTime(alert.issued_at) : ""}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="notification-footnote">
        Notifications are in-app and, when explicitly enabled, browser alerts
        while this page is open. Background push delivery is not implemented.
      </p>
    </section>
  );
}
