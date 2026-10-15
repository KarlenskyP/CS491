"""Pydantic models for activity data."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel


# ---------------------------------------------------------------------------
# Custom exceptions
# ---------------------------------------------------------------------------

class BoredAPIError(Exception):
    """Base exception for all Bored API client errors."""
    def __init__(self, message: str):
        self.message = message
        super().__init__(message)


class RateLimitError(BoredAPIError):
    """Raised when the upstream API returns HTTP 429."""
    def __init__(self, retry_after: int = 900):
        self.retry_after = retry_after
        super().__init__(
            f"Rate limit reached. Please wait {retry_after} seconds before trying again."
        )


class NoActivityFoundError(BoredAPIError):
    """Raised when no activity matches the given filters."""
    def __init__(self):
        super().__init__("No activities found matching your filters. Try a different combination.")


class UpstreamTimeoutError(BoredAPIError):
    """Raised when the upstream API does not respond in time."""
    def __init__(self):
        super().__init__("The activity service is taking too long to respond. Please try again.")


class UpstreamError(BoredAPIError):
    """Raised for any other upstream HTTP error."""
    def __init__(self, status_code: int):
        super().__init__(f"The activity service returned an unexpected error (HTTP {status_code}).")


# ---------------------------------------------------------------------------
# Response models
# ---------------------------------------------------------------------------

class ActivityResponse(BaseModel):
    """A single activity enriched with human-readable label fields."""
    activity: str
    type: str
    participants: int
    price: float
    accessibility: str       # raw string from API e.g. "Few to no challenges"
    price_label: str
    accessibility_label: str


class RandomActivityEnvelope(BaseModel):
    """Envelope for the /api/random response."""
    activity: ActivityResponse


class FilteredActivitiesEnvelope(BaseModel):
    """Envelope for the /api/filter response."""
    activities: List[ActivityResponse]


class ErrorResponse(BaseModel):
    """Structured error body returned on failure."""
    error: str
    message: str
    retry_after: Optional[int] = None


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

VALID_TYPES = frozenset({
    "education", "recreational", "social",
    "charity", "cooking", "relaxation", "busywork",
})

VALID_PARTICIPANTS = frozenset({1, 2, 3, 4, 5, 6, 8})


def price_label(price: float) -> str:
    """Convert a 0.0–1.0 price float to a human-readable label."""
    if price == 0.0:
        return "Free"
    if price <= 0.25:
        return "Low"
    if price <= 0.75:
        return "Medium"
    return "High"


# Mapping from the Bored API's accessibility strings to display labels.
# The API may include stray leading/trailing quotes or whitespace in some entries.
_ACCESSIBILITY_MAP = {
    "few to no challenges": "Easy",
    "minor challenges":     "Moderate",
    "major challenges":     "Challenging",
}


def accessibility_label(raw_accessibility: str) -> str:
    """
    Convert the Bored API accessibility string to a display label.

    The API returns strings like 'Few to no challenges', 'Minor challenges',
    or 'Major challenges'. We normalise before lookup and fall back gracefully.
    """
    normalised = raw_accessibility.strip().strip("'\"").lower()
    return _ACCESSIBILITY_MAP.get(normalised, raw_accessibility.strip().strip("'\""))


def enrich_activity(raw: dict) -> ActivityResponse:
    """Build an ActivityResponse from a raw Bored API dict."""
    p = float(raw.get("price", 0.0))
    a_raw = str(raw.get("accessibility", ""))
    return ActivityResponse(
        activity=raw.get("activity", ""),
        type=raw.get("type", ""),
        participants=int(raw.get("participants", 1)),
        price=p,
        accessibility=a_raw,
        price_label=price_label(p),
        accessibility_label=accessibility_label(a_raw),
    )
