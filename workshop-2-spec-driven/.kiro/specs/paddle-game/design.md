# Design Document: Paddle Game

## Overview

This document describes the architecture and implementation plan for a classic Pong-style paddle game running entirely in the browser. The game is a single-file (or lightly structured) HTML5 + vanilla JavaScript application — no build step, no framework — keeping the footprint minimal and the deployment trivial.

**Key goals:**
- A smooth 60 fps game loop driven by `requestAnimationFrame`
- Two play modes: single-player (vs AI) and local two-player
- Responsive canvas that scales to the viewport while preserving a 4:3 aspect ratio
- Clean separation between Input, Physics, AI, Rendering, and State Management concerns
- All game logic operates in *normalized coordinates* (0–1 range) internally; the Renderer scales to actual pixels at draw time, making the game resolution-independent

---

## Architecture

The game follows a classic **Entity-Component-System (ECS)-inspired loop** without a full ECS framework. Each subsystem owns a slice of responsibility and communicates through a shared `GameState` object rather than direct coupling.

```mermaid
flowchart TD
    Browser["Browser Events\n(keydown / keyup / resize)"]
    IH["InputHandler\n(key-state map)"]
    Loop["Game Loop\nrequestAnimationFrame"]
    PE["PhysicsEngine\n(ball + paddle movement)"]
    AI["AIController\n(right paddle in SP mode)"]
    SM["StateMachine\n(idle → playing → paused → game_over)"]
    R["Renderer\n(canvas draw calls)"]
    GS["GameState\n(shared data object)"]

    Browser -->|keydown/keyup| IH
    Browser -->|resize| R
    IH --> GS
    Loop -->|tick Δt| PE
    Loop -->|tick Δt| AI
    Loop -->|tick Δt| SM
    Loop -->|tick Δt| R
    PE --> GS
    AI --> GS
    SM --> GS
    R --> GS
```

### Game Loop Structure

```
requestAnimationFrame(tick)

tick(timestamp):
  Δt = min(timestamp - lastTimestamp, 50ms)   // cap to avoid spiral of death
  lastTimestamp = timestamp

  if state == PLAYING:
    InputHandler.apply(Δt)
    AIController.update(Δt)         // no-op in two-player mode
    PhysicsEngine.update(Δt)
    StateMachine.checkWinCondition()

  Renderer.draw()
  requestAnimationFrame(tick)
```

The delta-time cap of 50 ms prevents physics tunnelling when the tab is backgrounded or the frame rate drops sharply.

### Coordinate System

All positions and velocities are stored as **fractions of canvas dimensions**:

| Quantity | Internal unit | Example |
|---|---|---|
| X position | fraction of canvas width | 0.5 = center |
| Y position | fraction of canvas height | 0.5 = center |
| X velocity | canvas-widths per second | 0.5 = 300 px/s on 600 px canvas |
| Y velocity | canvas-heights per second | — |

This means physics constants like `BALL_INITIAL_SPEED = 0.5` mean "half a canvas-width per second." The Renderer multiplies by `canvas.width` or `canvas.height` before drawing.

---

## Components and Interfaces

### InputHandler

Maintains a `Map<string, boolean>` of currently-pressed keys. Translates key state into paddle velocity each tick.

```
InputHandler {
  keys: Map<string, boolean>

  onKeyDown(event): void
  onKeyUp(event): void
  clearAll(): void                       // called on pause / game_over
  applyPaddleVelocities(state, dt): void // writes to state.leftPaddle.vy, state.rightPaddle.vy
}
```

**Key bindings:**

| Key | Action |
|---|---|
| `W` | Player 1 up |
| `S` | Player 1 down |
| `ArrowUp` | Player 2 up (two-player only) |
| `ArrowDown` | Player 2 down (two-player only) |
| `Escape` | Toggle pause |

Opposing keys held simultaneously cancel — the handler sums the contributions (+1 up, −1 down) and writes 0 when they equal out (Req 3.8, 3.9).

---

### PhysicsEngine

Owns all movement and collision resolution.

```
PhysicsEngine {
  update(state, dt): void
    → movePaddles(state, dt)
    → moveBall(state, dt)
    → resolveWallCollisions(state)
    → resolvePaddleCollisions(state)
    → detectScoreEvent(state)
}
```

**Ball-paddle collision response** (Req 5.3, 5.4):

```
normalizedOffset = (ball.y - paddle.centerY) / (paddle.height / 2)  // −1 to +1
exitAngle = normalizedOffset * 60°   // ±60° maximum
ball.vx = ±speed * cos(exitAngle)
ball.vy =  speed * sin(exitAngle)
speed = min(speed * 1.05, MAX_SPEED)  // 5% increase per hit, capped at MAX_SPEED
```

The sign of `vx` is always away from the paddle that was hit.

---

### AIController

Operates only when `state.mode == SINGLE_PLAYER` and `state.gameState == PLAYING`.

```
AIController {
  targetOffset: number    // random offset in [−0.15*paddleHeight, +0.15*paddleHeight]
  lastBallDirX: number    // tracks direction change for re-rolling offset

  update(state, dt): void
}
```

**Logic per tick (Req 4.2–4.4):**

1. If `ball.vx > 0` (ball approaching right paddle):
   - If direction just changed from negative to positive, re-roll `targetOffset`
   - Compute `targetY = ball.y + targetOffset`
   - Clamp `targetY` so the right paddle stays fully within canvas bounds
   - Move right paddle toward `targetY` at up to `AI_MAX_SPEED` px/s
2. If `ball.vx ≤ 0`: hold position (Req 4.3)

---

### Renderer

Stateless draw calls — reads from `GameState` and writes only to the canvas context.

```
Renderer {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D

  resize(): void           // recalculate canvas dimensions on window resize
  draw(state): void
    → clearCanvas()
    → drawCenterLine()
    → drawPaddle(left)
    → drawPaddle(right)
    → drawBall()
    → drawScoreboard()
    → drawOverlay(state)   // start screen / paused / game_over
    → drawFlash(state)     // scoring flash animation
}
```

**Resize logic (Req 1.2, 1.4, 1.5):**
```
availableW = window.innerWidth
availableH = window.innerHeight
scale = min(availableW / BASE_W, availableH / BASE_H)
canvas.width  = max(BASE_W, floor(BASE_W * scale))
canvas.height = max(BASE_H, floor(BASE_H * scale))
// BASE_W = 480, BASE_H = 360 (4:3)
```

Visual element sizes are computed as percentages of the current canvas dimensions at draw time (Req 9.1, 9.2):

| Element | Rule |
|---|---|
| Ball radius | `max(8, canvas.width * 0.012)` |
| Paddle width | `max(10, canvas.width * 0.015)` |
| Paddle height | `max(60, canvas.height * 0.15)` |

---

### StateMachine

Manages `GameState.phase` transitions.

```
StateMachine {
  transition(state, event): void
}
```

**State diagram:**

```mermaid
stateDiagram-v2
    [*] --> MODE_SELECTION : page load
    MODE_SELECTION --> PLAYING : mode selected
    PLAYING --> PAUSED : Escape key
    PAUSED --> PLAYING : Escape key
    PLAYING --> SCORE_PAUSE : ball exits canvas
    SCORE_PAUSE --> PLAYING : 1-second timer expires
    PLAYING --> GAME_OVER : score reaches 7
    GAME_OVER --> MODE_SELECTION : Play Again
```

**Events driving transitions:**

| Event | From | To |
|---|---|---|
| `MODE_SELECTED` | `MODE_SELECTION` | `PLAYING` |
| `ESCAPE_PRESSED` | `PLAYING` | `PAUSED` |
| `ESCAPE_PRESSED` | `PAUSED` | `PLAYING` |
| `BALL_EXITED` | `PLAYING` | `SCORE_PAUSE` |
| `SCORE_TIMER_EXPIRED` | `SCORE_PAUSE` | `PLAYING` |
| `SCORE_REACHED_7` | `PLAYING` | `GAME_OVER` |
| `PLAY_AGAIN` | `GAME_OVER` | `MODE_SELECTION` |

When transitioning into `PAUSED` or `GAME_OVER`, `InputHandler.clearAll()` is called (Req 10.5).

---

## Data Models

All game data lives in a single plain JavaScript object, `GameState`. Subsystems read from and write to this object each tick.

```typescript
// Coordinate values: normalized [0, 1] fractions of canvas dimensions
// Velocity values:   canvas-dimension-fractions per second

interface Vec2 {
  x: number;
  y: number;
}

interface Ball {
  position: Vec2;    // normalized
  velocity: Vec2;    // normalized per second
  radius: number;    // pixels (computed from canvas width at draw time)
}

interface Paddle {
  x: number;         // normalized left edge
  y: number;         // normalized top edge
  width: number;     // pixels (computed from canvas width at draw time)
  height: number;    // pixels (computed from canvas height at draw time)
  vy: number;        // normalized per second (set by InputHandler or AIController)
}

type GamePhase =
  | "MODE_SELECTION"
  | "PLAYING"
  | "PAUSED"
  | "SCORE_PAUSE"
  | "GAME_OVER";

type GameMode = "SINGLE_PLAYER" | "TWO_PLAYER";

interface FlashState {
  active: boolean;
  side: "LEFT" | "RIGHT" | null;
  elapsed: number;   // ms since flash started
  duration: number;  // ms (≤ 500 per Req 9.4)
}

interface GameState {
  phase: GamePhase;
  mode: GameMode | null;

  ball: Ball;
  leftPaddle: Paddle;
  rightPaddle: Paddle;

  scoreLeft: number;
  scoreRight: number;

  scorePauseElapsed: number;  // ms elapsed during SCORE_PAUSE
  flash: FlashState;

  winningScore: number;       // 7 per Req 7.1
  winner: "LEFT" | "RIGHT" | null;
}
```

### Constants

```javascript
const BASE_W = 480;           // minimum canvas width (px)
const BASE_H = 360;           // minimum canvas height (px)
const ASPECT_RATIO = 4 / 3;

const PADDLE_SPEED = 400;           // px/s at BASE_H; scales with canvas height
const AI_MAX_SPEED = 350;           // px/s at BASE_H
const AI_ERROR_RANGE = 0.15;        // ±15% of paddle height

const BALL_INITIAL_SPEED = 300;     // px/s at BASE_W
const BALL_MAX_SPEED = 600;         // px/s at BASE_W
const BALL_SPEED_INCREMENT = 0.05;  // 5% per paddle hit

const MAX_BOUNCE_ANGLE_DEG = 60;
const SCORE_PAUSE_DURATION = 1000;  // ms
const FLASH_DURATION = 500;         // ms
const WIN_SCORE = 7;
const FRAME_CAP_MS = 50;            // max Δt to prevent spiral of death
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Ball Speed Monotonically Increases Up to Cap

*For any* sequence of ball-paddle collisions starting from initial speed, after each collision the ball's speed is strictly greater than before that collision (or equal to `BALL_MAX_SPEED` if the cap has been reached), and the speed never exceeds `BALL_MAX_SPEED`.

**Validates: Requirements 5.5**

---

### Property 2: Paddle Stays Within Canvas Bounds

*For any* paddle position, velocity, and time delta, after `PhysicsEngine.movePaddles` is applied the paddle's top edge is ≥ 0 and the paddle's bottom edge is ≤ canvas height (both in normalized units).

**Validates: Requirements 3.5, 3.6, 4.6**

---

### Property 3: Opposing Movement Keys Cancel

*For any* game state where both `W` and `S` are simultaneously pressed, `InputHandler.applyPaddleVelocities` SHALL produce a net vertical velocity of 0 for Player One's paddle. Likewise, any state where both `ArrowUp` and `ArrowDown` are simultaneously pressed produces a net vertical velocity of 0 for Player Two's paddle.

**Validates: Requirements 3.8, 3.9**

---

### Property 4: Ball Bounce Angle Stays Within ±60°

*For any* ball-paddle contact where the normalized offset is in [−1, 1], the exit angle of the ball from horizontal is within [−60°, 60°].

**Validates: Requirements 5.4**

---

### Property 5: Score Increment Round-Trip

*For any* game state, when the ball exits through the right boundary `scoreLeft` increases by exactly 1 and `scoreRight` is unchanged; when the ball exits through the left boundary `scoreRight` increases by exactly 1 and `scoreLeft` is unchanged.

**Validates: Requirements 6.2, 6.3**

---

### Property 6: Key-State Map Independence

*For any* combination of simultaneously pressed keys from {W, S, ArrowUp, ArrowDown}, the pressed state of each key in the map is independently set and not overridden by the presence or absence of any other key in the set.

**Validates: Requirements 10.1, 10.2, 10.3, 10.4**

---

### Property 7: Pause Toggle Is a Round-Trip

*For any* game in `PLAYING` state, pressing Escape transitions to `PAUSED`; pressing Escape again restores the state to `PLAYING` with the ball position, velocity, and scores unchanged.

**Validates: Requirements 8.1, 8.2**

---

### Property 8: Canvas Dimensions Maintain 4:3 Aspect Ratio

*For any* viewport width and height above the minimum thresholds, the canvas dimensions produced by `Renderer.resize()` satisfy `canvas.width / canvas.height ≈ 4/3` (within floating-point rounding) and `canvas.width ≥ 480` and `canvas.height ≥ 360`.

**Validates: Requirements 1.2, 1.4, 1.5**

---

### Property 9: AI Target Is Always Clamped Within Canvas

*For any* ball position and random offset, the target Y computed by `AIController` results in the right paddle being fully within the canvas (top edge ≥ 0, bottom edge ≤ canvas height in normalized units).

**Validates: Requirements 4.6**

---

## Error Handling

| Scenario | Handling Strategy |
|---|---|
| `requestAnimationFrame` not supported | Fallback to `setTimeout(tick, 16)` |
| Canvas 2D context unavailable | Display a plain-text error message in the page body |
| No input device detected on load | Display an error on the start screen (Req 2.5); game loop does not start |
| Delta-time spike (tab backgrounded) | Cap Δt at 50 ms to prevent physics tunnelling |
| Ball tunnelling through paddle at high speed | Swept AABB collision check: test all positions along the ball's path for the current frame |
| `resize` event fires mid-frame | Debounce resize handler by 100 ms; recalculate paddle/ball pixel sizes on next draw |

---

## Testing Strategy

### Unit Tests

Focused on pure-function behavior with specific examples and edge cases. Use a simple test runner (e.g., native Node.js `assert` module or Vitest with `--run`).

**PhysicsEngine:**
- Ball exits right boundary → `scoreLeft` increments, `scoreRight` unchanged
- Ball exits left boundary → `scoreRight` increments, `scoreLeft` unchanged
- Ball at top edge → vertical velocity negated, horizontal velocity unchanged
- Ball hits paddle center → exits horizontally (0° offset)
- Ball hits paddle edge → exits at ±60° (maximum deflection)
- Ball speed after paddle hit is 5% higher (when below cap)
- Ball speed is capped at `BALL_MAX_SPEED`

**InputHandler:**
- W + S simultaneously → net vy = 0
- ArrowUp + ArrowDown simultaneously → net vy = 0
- Duplicate keydown for same key → state unchanged
- keyup → key removed from pressed map
- `clearAll()` → map is empty

**StateMachine:**
- Each valid transition produces the correct next phase
- `ESCAPE_PRESSED` while in neither `PLAYING` nor `PAUSED` → no transition

**AIController:**
- Target Y clamped when ball near top edge
- Target Y clamped when ball near bottom edge
- Paddle does not move when `ball.vx ≤ 0`

**Renderer (sizing):**
- Viewport larger than BASE dimensions → canvas scales up maintaining 4:3
- Viewport smaller than BASE dimensions → canvas stays at minimum 480×360

### Property-Based Tests

Use [fast-check](https://github.com/dubzzz/fast-check) (TypeScript/JavaScript PBT library). Each test runs a minimum of **100 iterations**.

Tag format per test: `// Feature: paddle-game, Property N: <property text>`

| Property | Generator | Assertion |
|---|---|---|
| **P1** Ball speed cap | Arbitrary initial speed (0–599 px/s), random sequence of 1–20 paddle hits | Speed after each hit ≤ `BALL_MAX_SPEED`; speed after each hit ≥ speed before hit (or == `BALL_MAX_SPEED`) |
| **P2** Paddle bounds | Arbitrary paddle Y (−2 to 2 normalized), arbitrary vy, arbitrary Δt (0–50 ms) | After update: top ≥ 0, bottom ≤ 1 (normalized) |
| **P3** Key cancellation | Arbitrary boolean pair (wPressed, sPressed), same for arrow keys | Net vy for each player is 0 iff both keys in the pair are pressed |
| **P4** Bounce angle | Arbitrary normalized offset in [−1, 1] | `|atan2(vy, |vx|)| ≤ 60°` after collision |
| **P5** Score increment | Arbitrary game state with ball exiting left/right | Correct counter increments by exactly 1, other counter unchanged |
| **P6** Key-state independence | Arbitrary subset of {W, S, ArrowUp, ArrowDown} pressed simultaneously | Each key's state in the map matches whether it was in the pressed subset |
| **P7** Pause round-trip | Arbitrary `PLAYING` game state | After two Escape presses: phase == `PLAYING`, ball and scores unchanged |
| **P8** Canvas aspect ratio | Arbitrary viewport dimensions (100–4000 px each) | `canvas.width / canvas.height ≈ 4/3`; `canvas.width ≥ 480`; `canvas.height ≥ 360` |
| **P9** AI clamp | Arbitrary ball Y position and random offset in [−0.15, +0.15] of paddle height | `rightPaddle.y ≥ 0` and `rightPaddle.y + rightPaddle.height ≤ 1` (normalized) |

### Integration / Smoke Tests

- Full game loop: simulate 300 frames with two-player input → no exceptions thrown, canvas context methods called each frame
- Start-to-win: simulate a match where Player 1 always misses → after 7 scoring events `phase == GAME_OVER` and `winner == "RIGHT"`
- Resize during play: fire a resize event mid-match → canvas dimensions updated, game continues without reset
