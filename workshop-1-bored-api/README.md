# Workshop 1 — Bored API

A single-page web app that fetches random activities from the [Bored API](https://bored-api.appbrewery.com/), powered by a minimal Node.js/Express backend.

## Why a backend?

Browsers block direct calls to the Bored API from a web page because the API doesn't include `Access-Control-Allow-Origin` headers (CORS). The Express server acts as a proxy — it fetches the data server-side and forwards it to the browser, bypassing the restriction entirely.

```
Browser  →  GET /api/activity  →  Express (server.js)  →  Bored API
                                        ↓
Browser  ←  JSON response      ←  Express (server.js)
```

## Project structure

```
workshop-1-bored-api/
├── index.html   # Frontend UI (served as a static file by Express)
├── server.js    # Express server + /api/activity proxy endpoint
├── package.json
└── README.md
```

## Setup & running

**Prerequisites:** Node.js 18 or later (Node 24 recommended — uses built-in `fetch`, no extra deps needed).

```bash
# 1. Install dependencies
npm install

# 2. Start the server
npm start
```

Then open **http://localhost:3000** in your browser.

## API endpoint

| Method | Path            | Description                        |
|--------|-----------------|------------------------------------|
| GET    | `/api/activity` | Returns a random activity as JSON  |

Example response:
```json
{
  "activity": "Watch a classic movie",
  "type": "recreational",
  "participants": 1,
  "price": 0.1,
  "availability": 0.1,
  "duration": "hours",
  "kidFriendly": true,
  "link": "",
  "key": "8081693"
}
```
