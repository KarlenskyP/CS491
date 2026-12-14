# CS491

Coursework and projects for CS491.

| Project | What it is | Tech |
|---|---|---|
| [JUNIT](#junit--factorial-tests) | Unit tests for a `factorial` function | Java, JUnit 4 |
| [Workshop 1](#workshop-1--bored-api) | Random-activity web app with a proxy backend | Node.js, Express, HTML/JS |
| [Workshop 2](#workshop-2--paddle-game) | Spec-driven Pong-style game with tests | JavaScript, Canvas, Vitest |
| [React projects](#react-projects) | React front-end work | React |

---

## JUNIT — Factorial tests

JUnit tests for `Factorial.factorial(int n)`, which returns `n!` for `0 ≤ n ≤ 12` and throws `IllegalArgumentException` otherwise (13! overflows an `int`).

The minimum set of **9 tests** comes from two techniques:

- **Equivalence classes:** one value per region that behaves the same way: `-10`, `7`, `58`
- **Boundary cases:** the values at the edges: `-1`, `0`, `1`, `11`, `12`, `13`


**Files:** `JUNIT/junitdemo/Factorial.java`, `JUNIT/junitdemo/FactorialTest.java`


---

## Workshop 1 — Bored API

A single-page app that shows a random activity from the [Bored API](https://bored-api.appbrewery.com/). Browsers block direct calls to that API (CORS), so a small Express server fetches the data and passes it to the page.


---

## Workshop 2 — Paddle Game

A Pong-style game on an HTML canvas with a single-player mode against an AI and a two-player mode. It was built spec-first, and the tests are tied to the requirements. They cover input, paddle and ball physics, wall and paddle collisions, scoring and AI behavior, using Vitest and property-based tests (fast-check).


## React projects

React front-end work lives in `react-frontend/`.
