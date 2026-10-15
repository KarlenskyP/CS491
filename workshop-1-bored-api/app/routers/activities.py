"""Route handlers for activity endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from app.models.activity import (
    VALID_PARTICIPANTS,
    VALID_TYPES,
    ActivityResponse,
    ErrorResponse,
    FilteredActivitiesEnvelope,
    NoActivityFoundError,
    RateLimitError,
    UpstreamError,
    UpstreamTimeoutError,
    enrich_activity,
)
from app.services import bored_client

router = APIRouter(prefix="/api", tags=["activities"])


def _error_response(status: int, error: str, message: str, retry_after: Optional[int] = None) -> JSONResponse:
    """Build a consistent JSON error response."""
    body = ErrorResponse(error=error, message=message, retry_after=retry_after)
    return JSONResponse(status_code=status, content=body.model_dump(exclude_none=True))


def _handle_bored_error(exc: Exception) -> JSONResponse:
    """Map custom Bored API exceptions to HTTP error responses."""
    if isinstance(exc, RateLimitError):
        return _error_response(
            429,
            "rate_limit",
            exc.message,
            retry_after=exc.retry_after,
        )
    if isinstance(exc, NoActivityFoundError):
        return _error_response(404, "not_found", exc.message)
    if isinstance(exc, UpstreamTimeoutError):
        return _error_response(504, "timeout", exc.message)
    if isinstance(exc, UpstreamError):
        return _error_response(502, "upstream_error", exc.message)
    # Unexpected error — don't leak internals
    return _error_response(500, "server_error", "An unexpected error occurred. Please try again.")


@router.get(
    "/random",
    response_model=ActivityResponse,
    summary="Get a random activity",
    responses={
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
        502: {"model": ErrorResponse, "description": "Upstream API error"},
        504: {"model": ErrorResponse, "description": "Upstream timeout"},
    },
)
async def get_random():
    """Return a single random activity from the Bored API."""
    try:
        raw = await bored_client.get_random_activity()
        activity = enrich_activity(raw)
        return activity
    except Exception as exc:
        return _handle_bored_error(exc)


@router.get(
    "/filter",
    response_model=FilteredActivitiesEnvelope,
    summary="Get filtered activities",
    responses={
        400: {"model": ErrorResponse, "description": "Invalid filter parameters"},
        404: {"model": ErrorResponse, "description": "No activities found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
        502: {"model": ErrorResponse, "description": "Upstream API error"},
        504: {"model": ErrorResponse, "description": "Upstream timeout"},
    },
)
async def get_filtered(
    type: Optional[str] = Query(default=None, description="Activity type"),
    participants: Optional[int] = Query(default=None, description="Number of participants"),
):
    """Return activities matching the supplied type and/or participants filters."""
    # Validate type
    if type is not None and type not in VALID_TYPES:
        return _error_response(
            400,
            "invalid_params",
            f"Invalid type '{type}'. Must be one of: {', '.join(sorted(VALID_TYPES))}.",
        )

    # Validate participants
    if participants is not None and participants not in VALID_PARTICIPANTS:
        return _error_response(
            400,
            "invalid_params",
            f"Invalid participants value '{participants}'. Must be one of: {', '.join(str(p) for p in sorted(VALID_PARTICIPANTS))}.",
        )

    try:
        raw_list = await bored_client.get_filtered_activities(
            type_=type,
            participants=participants,
        )
        activities = [enrich_activity(r) for r in raw_list]
        return FilteredActivitiesEnvelope(activities=activities)
    except Exception as exc:
        return _handle_bored_error(exc)
