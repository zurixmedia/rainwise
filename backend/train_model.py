
import pandas as pd
import joblib

from pathlib import Path
from sklearn.ensemble import RandomForestRegressor, HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline

DATA_DIR = Path(__file__).parent / "data"

df = pd.read_csv(DATA_DIR / "benin_training_data.csv")
df["time"] = pd.to_datetime(df["time"])
df = df.sort_values("time").reset_index(drop=True)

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

target = "rain_next_24h"

X = df[features]
y = df[target]

# Chronological 70/15/15 split
n = len(df)
train_end = int(n * 0.70)
validation_end = int(n * 0.85)

X_train, y_train = X.iloc[:train_end], y.iloc[:train_end]
X_val, y_val = X.iloc[train_end:validation_end], y.iloc[train_end:validation_end]
X_test, y_test = X.iloc[validation_end:], y.iloc[validation_end:]

# Persistence baseline
baseline_predictions = X_test["rain_previous_24h"]

# Models
models = {
    "Random Forest": RandomForestRegressor(
        n_estimators=150,
        max_depth=12,
        min_samples_leaf=3,
        random_state=42,
        n_jobs=-1
    ),
    "Gradient Boosting": HistGradientBoostingRegressor(
        max_iter=150,
        max_leaf_nodes=20,
        learning_rate=0.08,
        random_state=42
    )
}

results = {}

for name, model in models.items():
    model.fit(X_train, y_train)

    val_predictions = model.predict(X_val)
    val_mae = mean_absolute_error(y_val, val_predictions)

    predictions = model.predict(X_test)

    results[name] = {
        "MAE": mean_absolute_error(y_test, predictions),
        "RMSE": mean_squared_error(y_test, predictions) ** 0.5,
        "validation_MAE": val_mae
    }

    print(f"\n{name}")
    print("Validation MAE:", round(val_mae, 3))
    print("Test MAE:", round(results[name]["MAE"], 3))
    print("Test RMSE:", round(results[name]["RMSE"], 3))

    # Save models
    joblib.dump(model, DATA_DIR / (name.lower().replace(" ", "_") + ".joblib"))

# Baseline evaluation
baseline_mae = mean_absolute_error(y_test, baseline_predictions)
baseline_rmse = mean_squared_error(y_test, baseline_predictions) ** 0.5

print("\nPERSISTENCE BASELINE")
print("Test MAE:", round(baseline_mae, 3))
print("Test RMSE:", round(baseline_rmse, 3))

print("\nMODEL COMPARISON")
for name, metrics in results.items():
    print(name, metrics)

print("\nTraining and evaluation complete.")
