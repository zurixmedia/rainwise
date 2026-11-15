from __future__ import annotations


NIHSA_FLOOD_PAGE = "https://www.nihsa.gov.ng/flood-drought"
NIHSA_ANNUAL_OUTLOOK = (
    "https://www.nihsa.gov.ng/atlas/P4_Annual_communities_map.html"
)


def get_exposure_context(latitude: float, longitude: float) -> dict[str, object]:
    return {
        "status": "unavailable",
        "classification": None,
        "selected_coordinates": {
            "latitude": latitude,
            "longitude": longitude,
        },
        "geography": (
            "NIHSA's accessible seasonal guidance is state-level; "
            "no verified classification is available for this coordinate."
        ),
        "assessment_period": "Current seasonal outlook; coordinate-level period unavailable.",
        "source": "National Hydrological Services Agency (NIHSA)",
        "source_url": NIHSA_FLOOD_PAGE,
        "annual_outlook_url": NIHSA_ANNUAL_OUTLOOK,
        "message": (
            "Local exposure data is unavailable. No neighborhood, street, "
            "or coordinate-level flood classification has been imported."
        ),
        "historical_context": (
            "Historical July–September 2026 assessments are not current warnings."
        ),
    }
