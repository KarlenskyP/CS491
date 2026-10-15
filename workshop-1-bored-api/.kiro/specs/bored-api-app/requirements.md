# Requirements: Bored? Activity Finder

## Overview

A full-stack web application that helps users discover activities when they're feeling bored. The app integrates with the Bored API (https://appbrewery.com) to fetch activity suggestions, supporting both random discovery and filtered search.

---

## Functional Requirements

### FR-1: Random Activity Discovery
- **FR-1.1** The UI must provide a "Surprise Me" button that triggers a request to the backend `/api/random` endpoint.
- **FR-1.2** The backend must call the Bored API `/random` endpoint and return a single random activity.
- **FR-1.3** The response must be displayed as a styled card showing:
  - Activity name/description
  - Activity type (formatted, e.g. "Education" not "education")
  - Number of participants
  - Price indicator (Free / Low / Medium / High based on numeric value)
  - Accessibility indicator (Easy / Moderate / Challenging based on numeric value)
- **FR-1.4** Each new "Surprise Me" request must replace the previously shown result.

### FR-2: Filtered Activity Search
- **FR-2.1** The UI must provide a filter panel with two independent dropdown menus:
  - **Type** dropdown: options are education, recreational, social, charity, cooking, relaxation, busywork (plus a "Any Type" default/no-filter option).
  - **Participants** dropdown: options are 1, 2, 3, 4, 5, 6, 8 (plus an "Any Number" default/no-filter option).
- **FR-2.2** A "Find Activity" button must submit the selected filters to the backend `/api/filter` endpoint.
- **FR-2.3** At least one filter must be selectable, but neither filter is required — both can be left on their default "Any" value.
- **FR-2.4** The backend must pass only the non-default filter values to the Bored API `/filter` endpoint as query parameters.
- **FR-2.5** Filtered results must be displayed in the same card format as FR-1.3.
- **FR-2.6** If the Bored API returns multiple matching activities, the frontend must display all of them in a responsive grid layout.

### FR-3: Loading States
- **FR-3.1** While any API request is in flight, the triggering button must show a spinner/loading indicator and be disabled to prevent duplicate requests.
- **FR-3.2** A loading message or skeleton placeholder must be displayed in the results area while the request is pending.

### FR-4: Error Handling
- **FR-4.1** If the Bored API returns no results for a filter combination, the UI must display a friendly "No activities found" message with a suggestion to try different filters.
- **FR-4.2** If the Bored API rate limit (100 requests per 15 minutes) is exceeded, the backend must detect the 429 response and return a structured error; the UI must display a clear, human-readable message explaining the rate limit and when to retry.
- **FR-4.3** For all other backend or network errors (5xx, timeouts, connectivity issues), the UI must display a generic error message without exposing internal details.
- **FR-4.4** Error messages must be dismissible by the user.

### FR-5: Responsive UI
- **FR-5.1** The application must be fully usable on desktop (≥1024px), tablet (768–1023px), and mobile (< 768px) screen widths.
- **FR-5.2** The filter dropdowns must stack vertically on mobile.
- **FR-5.3** The activity card grid must collapse to a single column on mobile.

---

## Non-Functional Requirements

### NFR-1: Performance
- Backend requests to the Bored API must complete within 5 seconds; the backend must set an appropriate HTTP timeout when calling the upstream API.

### NFR-2: Maintainability
- Backend logic must be organized into clearly separated modules: routing, Bored API client, and data models.
- Frontend logic must be separated into HTML structure, CSS presentation, and JavaScript behavior.

### NFR-3: Accessibility
- All interactive elements must have accessible labels (aria-label or visible text).
- Color contrast must meet WCAG AA standards.
- Focus states must be visible on all interactive elements.

### NFR-4: Security
- The backend must never expose raw upstream API errors or stack traces to the frontend.
- User input (filter values) must be validated server-side before being forwarded to the upstream API.

---

## Constraints

- **Language/Runtime**: Python 3.9+ with FastAPI; vanilla HTML/CSS/JavaScript (no frontend build step).
- **External API**: Bored API at `https://bored-api.appbrewery.com` — rate-limited to 100 requests per 15-minute window.
- **Deployment**: Single-host development server; `uvicorn` serves both the API and static frontend files.
- **Dependencies**: Minimal — `fastapi`, `uvicorn`, `httpx` for async HTTP client.

---

## Out of Scope

- User authentication or saved favorites.
- Caching layer for upstream API responses.
- Database persistence.
- Production deployment / containerization.
