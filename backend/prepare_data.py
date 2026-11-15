
import json
import pandas as pd
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"

with open(DATA_DIR / "benin_historical_weather.json", encoding="utf-8") as f:
    raw = json.load(f)

# Convert API response into a DataFrame
df = pd.DataFrame(raw["hourly"])
df["time"] = pd.to_datetime(df["time"])

# Sort chronologically
df = df.sort_values("time").reset_index(drop=True)

weather_columns = [
    "precipitation",
    "relative_humidity_2m",
    "temperature_2m",
    "surface_pressure",
    "wind_speed_10m",
    "cloud_cover"
]

# Check timestamp continuity
time_differences = df["time"].diff().dropna()

print("\n--- DATA QUALITY REPORT ---")
print("Total records:", len(df))
print("Date range:", df["time"].min(), "to", df["time"].max())
print("Duplicate timestamps:", df["time"].duplicated().sum())
print("Missing values:")
print(df[weather_columns].isna().sum())
print("Unexpected time gaps:", (time_differences != pd.Timedelta(hours=1)).sum())

# Create model features
df["rain_previous_24h"] = (
    df["precipitation"].rolling(24).sum()
)

# Predict total rainfall in the NEXT 24 hours
df["rain_next_24h"] = (
    df["precipitation"]
    .shift(-1)
    .rolling(24)
    .sum()
    .shift(-23)
)

# Add time-related features
df["hour"] = df["time"].dt.hour
df["month"] = df["time"].dt.month

# Remove rows that cannot be used for training
df = df.dropna().reset_index(drop=True)

output_file = DATA_DIR / "benin_training_data.csv"
df.to_csv(output_file, index=False)

print("\n--- TRAINING DATA ---")
print("Usable records:", len(df))
print("Saved to:", output_file)
print("\nSample:")
print(df.head(3).to_string(index=False))
