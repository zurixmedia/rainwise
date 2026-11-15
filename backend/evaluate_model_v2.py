
import pandas as pd

from pathlib import Path
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error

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

X = df[features]
y = df["rain_next_24h"]

n = len(df)
train_end = int(n * 0.70)
val_end = int(n * 0.85)
gap = 24

# Separate target windows by at least 24 hours
X_train, y_train = X.iloc[:train_end-gap], y.iloc[:train_end-gap]
X_val, y_val = X.iloc[train_end+gap:val_end-gap], y.iloc[train_end+gap:val_end-gap]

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

validation_scores = {}

for name, model in models.items():
    model.fit(X_train, y_train)
    predictions = model.predict(X_val)
    score = mean_absolute_error(y_val, predictions)
    validation_scores[name] = score
    print(f"{name} validation MAE: {score:.3f} mm")

best_name = min(validation_scores, key=validation_scores.get)
print("\nSelected model:", best_name)

# Keep test period untouched during model selection
test_start = val_end + gap
final_train_end = test_start - gap

X_final_train = X.iloc[:final_train_end]
y_final_train = y.iloc[:final_train_end]
X_test = X.iloc[test_start:]
y_test = y.iloc[test_start:]

best_model = models[best_name]
best_model.fit(X_final_train, y_final_train)

predictions = best_model.predict(X_test)
baseline = X_test["rain_previous_24h"]

print("\nFINAL TEST RESULTS")
print("Selected model:", best_name)
print("Test records:", len(X_test))
print("Model MAE:", round(mean_absolute_error(y_test, predictions), 3))
print("Model RMSE:", round(mean_squared_error(y_test, predictions) ** 0.5, 3))
print("Baseline MAE:", round(mean_absolute_error(y_test, baseline), 3))
print("Baseline RMSE:", round(mean_squared_error(y_test, baseline) ** 0.5, 3))
