def get_weather_summary(city: str = "Berlin") -> dict:
    return {
        "city": city,
        "condition": "Clear",
        "temperature_c": 22,
    }
