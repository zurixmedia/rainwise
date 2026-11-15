from datetime import datetime, timedelta
import unittest
from zoneinfo import ZoneInfo

from app.services.alerts import AlertThresholds, generate_rainfall_alerts


class RainfallAlertTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 15, 15, tzinfo=ZoneInfo("Africa/Lagos"))
        self.times = [
            (self.now.replace(tzinfo=None) + timedelta(hours=index)).isoformat(
                timespec="minutes"
            )
            for index in range(24)
        ]

    def make_forecast(self, rainfall, probability=None):
        return {
            "time": self.times,
            "precipitation": rainfall,
            "precipitation_probability": probability,
        }

    def test_heavy_rain_advisory_has_evidence_and_stable_id(self):
        rainfall = [0.0] * 24
        probability = [10.0] * 24
        rainfall[2:8] = [5.0] * 6
        probability[2:8] = [80.0] * 6
        forecast = self.make_forecast(rainfall, probability)

        first = generate_rainfall_alerts(
            forecast, 6.335, 5.6037, "2026-11-15T15:00:00", now=self.now
        )
        second = generate_rainfall_alerts(
            forecast, 6.335, 5.6037, "2026-11-15T15:00:00", now=self.now
        )

        self.assertEqual(len(first), 1)
        self.assertEqual(first[0]["type"], "heavy_rainfall_advisory")
        self.assertEqual(first[0]["severity"], "advisory")
        self.assertEqual(first[0]["evidence"]["forecast_rainfall_6h_mm"], 30.0)
        self.assertEqual(first[0]["id"], second[0]["id"])
        self.assertEqual(first[0]["status"], "provisional")

    def test_probability_and_rainfall_generate_a_watch(self):
        rainfall = [0.0] * 24
        probability = [20.0] * 24
        rainfall[1:7] = [1.0] * 6
        probability[1:7] = [65.0] * 6

        alerts = generate_rainfall_alerts(
            self.make_forecast(rainfall, probability),
            6.335,
            5.6037,
            "2026-11-15T15:00:00",
            now=self.now,
        )

        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["type"], "rainfall_watch")

    def test_unavailable_probability_does_not_prevent_rainfall_watch(self):
        rainfall = [0.0] * 24
        rainfall[1:7] = [2.0] * 6
        alerts = generate_rainfall_alerts(
            self.make_forecast(rainfall),
            6.335,
            5.6037,
            "2026-11-15T15:00:00",
            now=self.now,
            thresholds=AlertThresholds(rainfall_watch_6h_mm=10),
        )
        self.assertEqual(len(alerts), 1)

    def test_dry_and_past_forecasts_do_not_generate_alerts(self):
        rainfall = [0.0] * 24
        self.assertEqual(
            generate_rainfall_alerts(
                self.make_forecast(rainfall),
                6.335,
                5.6037,
                "2026-11-15T15:00:00",
                now=self.now,
            ),
            [],
        )


if __name__ == "__main__":
    unittest.main()
