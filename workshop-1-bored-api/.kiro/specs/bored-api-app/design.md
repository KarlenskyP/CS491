# Design: Bored? Activity Finder

## 1. System Architecture

```
┌─────────────────────────────────────────────────────┐
│                     Browser                          │
│                                                      │
│   index.html ──── style.css                         │
│       └──────────── app.js                          │
│             (fetch API calls)                        │
└────────────────────┬────────────────────────────────┘
                     │ HTTP (localhost:8000)
                     ▼
┌─────────────────────────────────────────────────────┐
│              FastAPI Application                     │
│                                                      │
│   main.py                                           │
│   ├── Static file mount  (GET /)                    │
│   ├── /api/random        (GET)                      │
│   └── /api/filter        (GET ?type=&participants=) │
│                                                      │
│   app/                                              │
│   ├── routers/activities.py   ← route handlers      │
│   ├── services/bored_client.py← httpx async client  │
│   └── models/activity.py     ← Pydantic models      │
└────────────────────┬────────────────────────────────┘
                     │ HTTPS
                     ▼
┌─────────────────────────────────────────────────────┐
│      Bored API  (bored-api.appbrewery.com)          │
│                                                      │
│   GET /random                                       │
│   GET /filter?type=&participants=                   │
└─────────────────────────────────────────────────────┘
```

---

## 2. Project File Structure

```
workshop-1-bored-api/
├── .kiro/
│   └── specs/
│       └── bored-api-app/
│           ├── requirements.md
│           └── design.md
├── app/
│   ├── __init__.py
│   ├── routers/
│   │   ├── __init__.py
│   │   └── activities.py       # FastAPI route handlers
│   ├── services/
│   │   ├── __init__.py
│   │   └── bored_client.py     # Async httpx wrapper for Bored API
│   └── models/
│       ├── __init__.py
│       └── activity.py         # Pydantic request/response models
├── static/
│   ├── index.html              # Single-page app shell
│   ├── style.css               # All styles (variables, layout, components)
│   └── app.js                  # All frontend logic
├── main.py                     # FastAPI app entry point
├── requirements.txt
└── README.md
```

---

## 3. Backend Design

### 3.1 Entry Point — `main.py`

- Creates the FastAPI application instance.
- Mounts `/static` to serve the `static/` directory.
- Mounts a catch-all route to serve `index.html` at `/` so the browser loads the SPA.
- Includes the `activities` router under the `/api` prefix.
- Configures CORS middleware (permissive for local dev).

### 3.2 Bored API Client — `app/services/bored_client.py`

Async singleton using `httpx.AsyncClient`.

```
BASE_URL = "https://bored-api.appbrewery.com"
TIMEOUT  = 5.0  # seconds

async def get_random_activity() -> dict
async def get_filtered_activities(type: str | None, participants: int | None) -> list[dict]
```

**Error mapping:**

| Upstream condition | Raised exception |
|--------------------|-----------------|
| HTTP 429           | `RateLimitError` |
| HTTP 404 / empty list | `NoActivityFoundError` |
| Timeout            | `UpstreamTimeoutError` |
| Any other HTTP error | `UpstreamError` |

All custom exceptions carry a `message: str` and optional `retry_after: int` (seconds, for rate-limit).

### 3.3 Pydantic Models — `app/models/activity.py`

```python
class ActivityResponse(BaseModel):
    activity: str
    type: str
    participants: int
    price: float          # 0.0–1.0 from upstream
    accessibility: float  # 0.0–1.0 from upstream
    # Derived display fields added by the backend:
    price_label: str        # "Free" | "Low" | "Medium" | "High"
    accessibility_label: str  # "Easy" | "Moderate" | "Challenging"

class FilterParams(BaseModel):
    type: str | None = None
    participants: int | None = None
```

**Price label mapping:**
- 0.0 → "Free"
- 0.01–0.25 → "Low"
- 0.26–0.75 → "Medium"
- 0.76–1.0 → "High"

**Accessibility label mapping:**
- 0.0–0.25 → "Easy"
- 0.26–0.75 → "Moderate"
- 0.76–1.0 → "Challenging"

### 3.4 Route Handlers — `app/routers/activities.py`

#### `GET /api/random`

```
1. Call bored_client.get_random_activity()
2. Map raw dict → ActivityResponse (add derived labels)
3. Return 200 { activity: ActivityResponse }
```

Error responses:

| Exception          | HTTP Status | Response body                                      |
|--------------------|-------------|-----------------------------------------------------|
| RateLimitError     | 429         | `{ "error": "rate_limit", "message": "...", "retry_after": N }` |
| NoActivityFoundError | 404       | `{ "error": "not_found", "message": "..." }`       |
| UpstreamTimeoutError | 504       | `{ "error": "timeout", "message": "..." }`         |
| UpstreamError      | 502         | `{ "error": "upstream_error", "message": "..." }`  |

#### `GET /api/filter?type=&participants=`

```
1. Validate type value is in allowed set (or None)
2. Validate participants value is in allowed set (or None)
3. Call bored_client.get_filtered_activities(type, participants)
4. Map each raw dict → ActivityResponse
5. Return 200 { activities: list[ActivityResponse] }
```

Same error response table as above.

---

## 4. Frontend Design

### 4.1 HTML Structure (`static/index.html`)

```
<body>
  <header>          ← App title + tagline
  <main>
    ├── <section.hero>
    │     └── <button#surprise-btn>  "Surprise Me 🎲"
    ├── <section.filter-panel>
    │     ├── <select#type-select>
    │     ├── <select#participants-select>
    │     └── <button#filter-btn>    "Find Activity"
    └── <section#results>
          ├── <div#loading>          (hidden by default)
          ├── <div#error-banner>     (hidden by default)
          └── <div#cards-grid>       ← activity cards injected here
  <footer>
```

### 4.2 Activity Card Component (DOM template)

Each activity is rendered as:

```html
<article class="activity-card">
  <div class="card-header">
    <span class="type-badge type-{type}">{Type}</span>
  </div>
  <h2 class="card-title">{activity}</h2>
  <div class="card-meta">
    <div class="meta-item">
      <span class="meta-icon">👥</span>
      <span>{participants} participant(s)</span>
    </div>
    <div class="meta-item">
      <span class="meta-icon">💰</span>
      <span>{price_label}</span>
    </div>
    <div class="meta-item">
      <span class="meta-icon">♿</span>
      <span>{accessibility_label}</span>
    </div>
  </div>
</article>
```

### 4.3 JavaScript Architecture (`static/app.js`)

Modules (logical sections within a single file):

```
CONFIG          ← API base URL, endpoint paths
STATE           ← { isLoading: bool }
API             ← fetchRandom(), fetchFiltered(type, participants)
RENDER          ← renderCards(activities[]), renderError(msg), showLoading(), hideLoading()
HANDLERS        ← onSurpriseClick(), onFilterClick()
INIT            ← addEventListener bindings on DOMContentLoaded
```

**Request flow:**

```
User clicks button
  → setLoading(true)   [disable button, show spinner]
  → API.fetch*()
  → on success: RENDER.renderCards()
  → on error:   RENDER.renderError()
  → setLoading(false)  [re-enable button, hide spinner]
```

**Error handling in JS:**

```javascript
// Checks response.ok; if not, reads JSON body and maps error codes:
// "rate_limit"     → "You've hit the rate limit (100 req/15 min). Please wait N seconds."
// "not_found"      → "No activities match your filters. Try a different combination."
// "timeout"        → "The activity service is taking too long. Please try again."
// default          → "Something went wrong. Please try again."
```

### 4.4 CSS Design System (`static/style.css`)

**Design tokens (CSS custom properties):**

```css
--color-primary:       #6C63FF   /* purple accent */
--color-primary-dark:  #4B44CC
--color-bg:            #0F0F1A   /* deep dark background */
--color-surface:       #1A1A2E   /* card surface */
--color-surface-2:     #22223B   /* elevated surface */
--color-text:          #E8E8F0
--color-text-muted:    #8888AA
--color-success:       #4ECDC4
--color-error:         #FF6B6B
--radius-card:         16px
--shadow-card:         0 4px 24px rgba(0,0,0,0.4)
--transition-default:  0.2s ease
```

**Type badge color map:**

| Type         | Color        |
|--------------|-------------|
| education    | `#4ECDC4`   |
| recreational | `#45B7D1`   |
| social       | `#96CEB4`   |
| charity      | `#FECA57`   |
| cooking      | `#FF9FF3`   |
| relaxation   | `#A29BFE`   |
| busywork     | `#FD7272`   |

**Layout breakpoints:**

| Breakpoint | Cards per row |
|------------|--------------|
| ≥ 1024px   | 3            |
| 768–1023px | 2            |
| < 768px    | 1            |

---

## 5. API Contract (Frontend ↔ Backend)

### `GET /api/random`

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

**Response 429:**
```json
{
  "error": "rate_limit",
  "message": "Rate limit reached. Please wait before making more requests.",
  "retry_after": 900
}
```

### `GET /api/filter?type=education&participants=1`

**Response 200:**
```json
{
  "activities": [
    {
      "activity": "Learn Express.js",
      "type": "education",
      "participants": 1,
      "price": 0.0,
      "accessibility": 0.25,
      "price_label": "Free",
      "accessibility_label": "Easy"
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

## 6. Data Flow Diagrams

### Surprise Me Flow
```
[Click "Surprise Me"]
      │
      ▼
[setLoading(true)]
      │
      ▼
[GET /api/random] ──► [bored_client.get_random_activity()]
      │                        │
      │               [GET bored-api.appbrewery.com/random]
      │                        │
      ◄────────────────────────┘
      │
      ├── 200 → [renderCards([activity])]
      └── err → [renderError(message)]
      │
      ▼
[setLoading(false)]
```

### Filter Flow
```
[Click "Find Activity"]
      │
      ▼
[read type + participants from selects]
      │
      ▼
[setLoading(true)]
      │
      ▼
[GET /api/filter?type=X&participants=Y]
      │          │
      │  [bored_client.get_filtered_activities(type, participants)]
      │          │
      │  [GET bored-api.appbrewery.com/filter?type=X&participants=Y]
      │          │
      ◄──────────┘
      │
      ├── 200 → [renderCards(activities[])]
      └── err → [renderError(message)]
      │
      ▼
[setLoading(false)]
```
