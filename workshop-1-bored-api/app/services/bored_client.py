"""Async HTTP client for the Bored API."""

from __future__ import annotations

from typing import Optional

import httpx

from app.models.activity import (
    NoActivityFoundError,
    RateLimitError,
    UpstreamError,
    UpstreamTimeoutError,
)

BASE_URL = "https://bored-api.appbrewery.com"
TIMEOUT = 5.0  # seconds


async def _get(path: str, params: dict | None = None) -> dict | list:
    """
    Shared async GET helper.

    Raises custom exceptions for all known error conditions so that
    route handlers never have to deal with raw httpx errors.
    """
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(f"{BASE_URL}{path}", params=params)
    except httpx.TimeoutException:
        raise UpstreamTimeoutError()
    except httpx.RequestError as exc:
        raise UpstreamError(0) from exc

    if response.status_code == 429:
        # Some implementations include a Retry-After header
        retry_after = int(response.headers.get("Retry-After", 900))
        raise RateLimitError(retry_after=retry_after)

    if response.status_code == 404:
        raise NoActivityFoundError()

    if not response.is_success:
        raise UpstreamError(response.status_code)

    data = response.json()

    # The /filter endpoint returns a list; /random returns a dict.
    # Both are passed back as-is for the caller to handle.
    if isinstance(data, list) and len(data) == 0:
        raise NoActivityFoundError()

    # Some API versions return {"error": "No activity found with the specified parameters"}
    if isinstance(data, dict) and "error" in data:
        raise NoActivityFoundError()

    return data


async def get_random_activity() -> dict:
    """Fetch a single random activity from the Bored API."""
    result = await _get("/random")
    assert isinstance(result, dict), "Expected a dict from /random"
    return result


async def get_filtered_activities(
    type_: Optional[str] = None,
    participants: Optional[int] = None,
) -> list:
    """
    Fetch activities matching the given filters.

    Both parameters are optional. Only non-None values are sent to the API.
    """
    params: dict = {}
    if type_ is not None:
        params["type"] = type_
    if participants is not None:
        params["participants"] = participants

    result = await _get("/filter", params=params if params else None)

    # /filter always returns a list
    if isinstance(result, dict):
        # Edge case: API returned a single object instead of a list
        return [result]

    assert isinstance(result, list)
    return result
