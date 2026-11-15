
import joblib
import pandas as pd

from pathlib import Path
from sklearn.ensemble import HistGradientBoostingRegressor

DATA_DIR = Path(__file__).parent / "data"

df = pd.read_csv(DATA_DIR / "benin_training_data.csv")

features = [
    "precipitation",
    "relative_humidity_2m",
    "temperature_2m",
    "surface_pressure",
    "wind_speed_10m",
    "cloud_cover",
    "rain_previous_24h",
    "hour",
    "month"
]

model = HistGradientBoostingRegressor(
    max_iter=150,
    max_leaf_nodes=20,
    learning_rate=0.08,
    random_state=42
)

model.fit(df[features], df["rain_next_24h"])

joblib.dump(model, DATA_DIR / "rainwise_model.joblib")

print("Rainwise model saved successfully.")
