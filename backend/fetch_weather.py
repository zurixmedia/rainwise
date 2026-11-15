import urllib.parse
import json
import urllib.request
from pathlib import Path

BASE_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"

params = {
    "latitude": 6.3350,
    "longitude": 5.6037,
    "start_date": "2022-01-01",
    "end_date": "2025-12-31",
    "hourly": (
        "precipitation,"
        "relative_humidity_2m,"
        "temperature_2m,"
        "surface_pressure,"
        "wind_speed_10m,"
        "cloud_cover"
    ),
    "timezone": "Africa/Lagos"
}

url = BASE_URL + "?" + urllib.parse.urlencode(params)

print("Downloading historical weather data...")

with urllib.request.urlopen(url, timeout=120) as response:
    data = json.loads(response.read().decode("utf-8"))

output = Path(__file__).parent / "data"
output.mkdir(exist_ok=True)

file_path = output / "benin_historical_weather.json"

with open(file_path, "w", encoding="utf-8") as file:
    json.dump(data, file, indent=2)

print("Download complete!")
print("Location:", file_path)
print("Timezone:", data.get("timezone"))
print("Hourly records:", len(data.get("hourly", {}).get("time", [])))
print("Available variables:", list(data.get("hourly", {}).keys()))
