# Bored? Activity Finder

A full-stack web application that helps you find something to do when you're bored. Powered by the [Bored API](https://bored-api.appbrewery.com).

---

## Features

- **Surprise Me** — get a completely random activity with one click
- **Filter by type** — education, recreational, social, charity, cooking, relaxation, busywork
- **Filter by participants** — 1 through 8 people
- Rich activity cards showing name, type, participant count, cost, and accessibility level
- Loading spinners, friendly error messages, and rate-limit detection
- Fully responsive — desktop, tablet, and mobile

---

## Tech Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Backend  | Python 3.9+, FastAPI, httpx       |
| Server   | Uvicorn (ASGI)                    |
| Frontend | Vanilla HTML / CSS / JavaScript   |
| Data     | Bored API (bored-api.appbrewery.com) |

---

## Project Structure

```
workshop-1-bored-api/
├── app/
│   ├── models/
│   │   └── activity.py       # Pydantic models, custom exceptions, helpers
│   ├── routers/
│   │   └── activities.py     # GET /api/random  &  GET /api/filter
│   └── services/
│       └── bored_client.py   # Async httpx wrapper for the Bored API
├── static/
│   ├── index.html            # Single-page application shell
│   ├── style.css             # Full design system (dark theme, responsive)
│   └── app.js                # All frontend logic
├── main.py                   # FastAPI app entry point
├── requirements.txt
└── .kiro/specs/bored-api-app/
    ├── requirements.md       # Functional & non-functional requirements
    └── design.md             # Architecture, API contracts, component breakdown
```

---

## Quick Start

### 1. Create and activate a virtual environment

```bash
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
```

### 2. Install dependencies

```bash
pip install -r requirements.txt
```

### 3. Run the development server

```bash
uvicorn main:app --reload
```

### 4. Open the app

Navigate to [http://localhost:8000](http://localhost:8000) in your browser.

The interactive API docs are available at [http://localhost:8000/docs](http://localhost:8000/docs).

---

## API Endpoints

### `GET /api/random`

Returns a single random activity.

**Response 200:**
```json
{
  "activity": "Learn Express.js",
  "type": "education",
  "participants": 1,
  "price": 0.0,
  "accessibility": 0.25,
  "price_label": "Free",
  "accessibility_label": "Easy"
}
```

**Response 429 (rate limited):**
```json
{
  "error": "rate_limit",
  "message": "Rate limit reached. Please wait 900 seconds before trying again.",
  "retry_after": 900
}
```

---

### `GET /api/filter`

Returns activities matching the supplied filters. Both query parameters are optional.

| Parameter      | Type    | Example values                                                        |
|----------------|---------|-----------------------------------------------------------------------|
| `type`         | string  | `education`, `recreational`, `social`, `charity`, `cooking`, `relaxation`, `busywork` |
| `participants` | integer | `1`, `2`, `3`, `4`, `5`, `6`, `8`                                    |

**Example:** `GET /api/filter?type=cooking&participants=2`

**Response 200:**
```json
{
  "activities": [
    {
      "activity": "Cook a new recipe",
      "type": "cooking",
      "participants": 2,
      "price": 0.3,
      "accessibility": 0.3,
      "price_label": "Medium",
      "accessibility_label": "Moderate"
    }
  ]
}
```

**Response 404 (no results):**
```json
{
  "error": "not_found",
  "message": "No activities found matching your filters."
}
```

---

## Rate Limits

The upstream Bored API enforces a limit of **100 requests per 15-minute window**. When this limit is hit, the app displays a clear message telling you how long to wait.

---

## Accessibility

- All interactive elements have ARIA labels
- Keyboard navigable (Tab + Enter)
- Color contrast meets WCAG AA
- `aria-live` region announces new results to screen readers
