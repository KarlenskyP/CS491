# Implementation Plan: Paddle Game

## Overview

Implement a single-file (or lightly structured) HTML5 + vanilla JavaScript Pong-style paddle game. The implementation follows the ECS-inspired architecture defined in the design: shared `GameState` object, `InputHandler`, `PhysicsEngine`, `AIController`, `Renderer`, `StateMachine`, and a `requestAnimationFrame` game loop. Property-based tests use `fast-check`.

---

## Tasks

- [x] 1. Project scaffolding and file structure
  - Create `index.html` with a `<canvas id="game">` element, `<script>` tag linking `game.js`, and minimal CSS to center the canvas and set `body` background to black
  - Create `game.js` as the single JavaScript module
  - Create `game.test.js` (or `game.test.ts`) for all unit and property-based tests; add `fast-check` as a dev dependency via `npm init -y && npm install --save-dev fast-check vitest`
  - Create `package.json` scripts: `"test": "vitest --run"`
  - _Requirements: 1.1_

- [x] 2. Define constants and GameState factory
  - [x] 2.1 Define all constants at the top of `game.js`
    - `BASE_W`, `BASE_H`, `ASPECT_RATIO`, `PADDLE_SPEED`, `AI_MAX_SPEED`, `AI_ERROR_RANGE`, `BALL_INITIAL_SPEED`, `BALL_MAX_SPEED`, `BALL_SPEED_INCREMENT`, `MAX_BOUNCE_ANGLE_DEG`, `SCORE_PAUSE_DURATION`, `FLASH_DURATION`, `WIN_SCORE`, `FRAME_CAP_MS`
    - _Requirements: 3.1, 5.1, 5.5, 7.1_

  - [x] 2.2 Implement `createInitialGameState()` factory function
    - Returns a fully initialized `GameState` object matching the data model in the design (phase `MODE_SELECTION`, null mode, centered ball and paddles, scores 0)
    - _Requirements: 2.1, 6.1_

- [x] 3. Implement InputHandler
  - [x] 3.1 Implement `InputHandler` with `keys` Map and `onKeyDown` / `onKeyUp` / `clearAll` methods
    - `onKeyDown`: ignore duplicate keydown (key already marked pressed); mark key as pressed
    - `onKeyUp`: mark key as not pressed
    - `clearAll`: clear entire map
    - Only track W, S, ArrowUp, ArrowDown, Escape
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

  - [x] 3.2 Implement `InputHandler.applyPaddleVelocities(state, dt)`
    - Sum contributions for each player (W=+1 up, S=−1 down; ArrowUp=+1 up, ArrowDown=−1 down); write net 0 when both keys in a pair are pressed
    - Only apply paddle velocity when `state.phase === 'PLAYING'`
    - In single-player mode, ignore ArrowUp / ArrowDown inputs
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.7, 3.8, 3.9, 8.5_

  - [ ]* 3.3 Write property test for InputHandler — Property 3: Opposing Movement Keys Cancel
    - `// Feature: paddle-game, Property 3: Opposing movement keys cancel`
    - Generator: arbitrary booleans for (wPressed, sPressed) and (arrowUpPressed, arrowDownPressed)
    - Assert net vy === 0 when both keys in a pair are pressed
    - **Property 3: Opposing Movement Keys Cancel**
    - **Validates: Requirements 3.8, 3.9**

  - [ ]* 3.4 Write property test for InputHandler — Property 6: Key-State Map Independence
    - `// Feature: paddle-game, Property 6: Key-state map independence`
    - Generator: arbitrary subset of {W, S, ArrowUp, ArrowDown}
    - Assert each key's pressed state in the map matches whether it was in the pressed subset
    - **Property 6: Key-State Map Independence**
    - **Validates: Requirements 10.1, 10.2, 10.3, 10.4**

  - [ ]* 3.5 Write unit tests for InputHandler
    - W + S simultaneously → net vy = 0
    - ArrowUp + ArrowDown simultaneously → net vy = 0
    - Duplicate keydown for same key → state unchanged
    - keyup → key removed from pressed map
    - `clearAll()` → map is empty
    - _Requirements: 3.8, 3.9, 10.3, 10.4, 10.5_

- [x] 4. Implement PhysicsEngine
  - [x] 4.1 Implement `PhysicsEngine.movePaddles(state, dt)`
    - Apply `vy` to each paddle's `y` position scaled by `dt`
    - Clamp both paddles so top edge ≥ 0 and bottom edge ≤ 1 (normalized)
    - _Requirements: 3.1, 3.2, 3.5, 3.6_

  - [ ]* 4.2 Write property test for PhysicsEngine — Property 2: Paddle Stays Within Canvas Bounds
    - `// Feature: paddle-game, Property 2: Paddle stays within canvas bounds`
    - Generator: arbitrary paddle Y (−2 to 2 normalized), arbitrary vy, arbitrary Δt (0–50 ms)
    - Assert after update: top ≥ 0, bottom ≤ 1 (normalized)
    - **Property 2: Paddle Stays Within Canvas Bounds**
    - **Validates: Requirements 3.5, 3.6, 4.6**

  - [x] 4.3 Implement `PhysicsEngine.moveBall(state, dt)`
    - Advance `ball.position` by `ball.velocity * dt`
    - _Requirements: 5.1_

  - [x] 4.4 Implement `PhysicsEngine.resolveWallCollisions(state)`
    - Reflect `ball.velocity.y` when ball top/bottom edge touches canvas boundary (normalized 0 or 1)
    - _Requirements: 5.2_

  - [x] 4.5 Implement `PhysicsEngine.resolvePaddleCollisions(state)`
    - Detect ball–left-paddle and ball–right-paddle overlap
    - Compute `normalizedOffset = (ball.y − paddle.centerY) / (paddle.height / 2)`
    - `exitAngle = normalizedOffset * 60°`; set `vx` and `vy` from angle and current speed, `vx` sign always away from paddle
    - Increase speed by 5%, cap at `BALL_MAX_SPEED`
    - Include swept AABB check along ball path to prevent tunnelling
    - _Requirements: 5.3, 5.4, 5.5_

  - [ ]* 4.6 Write property test for PhysicsEngine — Property 1: Ball Speed Monotonically Increases Up to Cap
    - `// Feature: paddle-game, Property 1: Ball speed monotonically increases up to cap`
    - Generator: arbitrary initial speed (0–599 px/s), random sequence of 1–20 paddle hits
    - Assert speed after each hit ≤ `BALL_MAX_SPEED`; speed after each hit ≥ speed before hit (or == `BALL_MAX_SPEED`)
    - **Property 1: Ball Speed Monotonically Increases Up to Cap**
    - **Validates: Requirements 5.5**

  - [ ]* 4.7 Write property test for PhysicsEngine — Property 4: Ball Bounce Angle Stays Within ±60°
    - `// Feature: paddle-game, Property 4: Ball bounce angle stays within ±60°`
    - Generator: arbitrary normalized offset in [−1, 1]
    - Assert `|atan2(vy, |vx|)| ≤ 60°` after collision
    - **Property 4: Ball Bounce Angle Stays Within ±60°**
    - **Validates: Requirements 5.4**

  - [x] 4.8 Implement `PhysicsEngine.detectScoreEvent(state)`
    - If ball exits right boundary: increment `scoreLeft`, freeze ball, set `phase` to `SCORE_PAUSE`, record `flash` state for right side
    - If ball exits left boundary: increment `scoreRight`, freeze ball, set `phase` to `SCORE_PAUSE`, record `flash` state for left side
    - _Requirements: 5.6, 6.2, 6.3, 6.6_

  - [ ]* 4.9 Write property test for PhysicsEngine — Property 5: Score Increment Round-Trip
    - `// Feature: paddle-game, Property 5: Score increment round-trip`
    - Generator: arbitrary game state with ball positioned exiting left or right
    - Assert correct counter increments by exactly 1, other counter unchanged
    - **Property 5: Score Increment Round-Trip**
    - **Validates: Requirements 6.2, 6.3**

  - [ ]* 4.10 Write unit tests for PhysicsEngine
    - Ball exits right boundary → `scoreLeft` increments, `scoreRight` unchanged
    - Ball exits left boundary → `scoreRight` increments, `scoreLeft` unchanged
    - Ball at top edge → vertical velocity negated, horizontal velocity unchanged
    - Ball hits paddle center → exits at 0° (no vertical component)
    - Ball hits paddle edge → exits at ±60°
    - Ball speed after paddle hit is 5% higher (when below cap)
    - Ball speed is capped at `BALL_MAX_SPEED`
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 6.2, 6.3_

- [x] 5. Checkpoint — Ensure all physics and input tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement AIController
  - [x] 6.1 Implement `AIController` with `targetOffset` and `lastBallDirX` state
    - On each `update(state, dt)` call:
      1. No-op if mode is not `SINGLE_PLAYER` or phase is not `PLAYING`
      2. If `ball.vx > 0` (ball approaching right): re-roll `targetOffset` on direction change; compute `targetY = ball.y + targetOffset`; clamp so paddle stays fully within canvas; move right paddle toward `targetY` at up to `AI_MAX_SPEED`
      3. If `ball.vx ≤ 0`: hold position
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [ ]* 6.2 Write property test for AIController — Property 9: AI Target Is Always Clamped Within Canvas
    - `// Feature: paddle-game, Property 9: AI target is always clamped within canvas`
    - Generator: arbitrary ball Y position and random offset in [−0.15, +0.15] of paddle height
    - Assert `rightPaddle.y ≥ 0` and `rightPaddle.y + rightPaddle.height ≤ 1` (normalized)
    - **Property 9: AI Target Is Always Clamped Within Canvas**
    - **Validates: Requirements 4.6**

  - [ ]* 6.3 Write unit tests for AIController
    - Target Y clamped when ball near top edge
    - Target Y clamped when ball near bottom edge
    - Paddle does not move when `ball.vx ≤ 0`
    - _Requirements: 4.2, 4.3, 4.6_

- [x] 7. Implement StateMachine
  - [x] 7.1 Implement `StateMachine.transition(state, event)` covering all valid transitions
    - `MODE_SELECTED` → `PLAYING` (initialize ball launch direction, reset paddles)
    - `ESCAPE_PRESSED` from `PLAYING` → `PAUSED`; call `InputHandler.clearAll()`
    - `ESCAPE_PRESSED` from `PAUSED` → `PLAYING`
    - `ESCAPE_PRESSED` from any other phase → no-op
    - `BALL_EXITED` → `SCORE_PAUSE`
    - `SCORE_TIMER_EXPIRED` → `PLAYING` (re-launch ball toward side that conceded)
    - `SCORE_REACHED_7` → `GAME_OVER`; call `InputHandler.clearAll()`
    - `PLAY_AGAIN` → `MODE_SELECTION`; reset scores and ball
    - _Requirements: 2.1, 2.2, 2.3, 6.4, 6.5, 7.1, 7.4, 8.1, 8.2, 8.3, 10.5_

  - [ ]* 7.2 Write property test for StateMachine — Property 7: Pause Toggle Is a Round-Trip
    - `// Feature: paddle-game, Property 7: Pause toggle is a round-trip`
    - Generator: arbitrary `PLAYING` game state (arbitrary ball position/velocity, scores)
    - Apply `ESCAPE_PRESSED` twice; assert `phase === 'PLAYING'`, ball position and velocity unchanged, scores unchanged
    - **Property 7: Pause Toggle Is a Round-Trip**
    - **Validates: Requirements 8.1, 8.2**

  - [ ]* 7.3 Write unit tests for StateMachine
    - Each valid transition produces the correct next phase
    - `ESCAPE_PRESSED` while phase is neither `PLAYING` nor `PAUSED` → no transition
    - _Requirements: 7.1, 8.1, 8.2, 8.3_

- [x] 8. Implement Renderer
  - [x] 8.1 Implement `Renderer.resize()` with the aspect-ratio scaling logic
    - `scale = min(innerWidth / BASE_W, innerHeight / BASE_H)`; enforce minimum 480×360
    - Debounce resize event by 100 ms
    - _Requirements: 1.2, 1.4, 1.5_

  - [ ]* 8.2 Write property test for Renderer — Property 8: Canvas Dimensions Maintain 4:3 Aspect Ratio
    - `// Feature: paddle-game, Property 8: Canvas dimensions maintain 4:3 aspect ratio`
    - Generator: arbitrary viewport dimensions (100–4000 px each)
    - Assert `canvas.width / canvas.height ≈ 4/3`; `canvas.width ≥ 480`; `canvas.height ≥ 360`
    - **Property 8: Canvas Dimensions Maintain 4:3 Aspect Ratio**
    - **Validates: Requirements 1.2, 1.4, 1.5**

  - [x] 8.3 Implement `Renderer.draw(state)` — static elements
    - `clearCanvas()`: fill black background
    - `drawCenterLine()`: dashed 2 px stroke vertically centered
    - `drawPaddle(paddle)`: filled rectangle using computed pixel sizes (`max(10, width*0.015)` × `max(60, height*0.15)`)
    - `drawBall()`: filled circle with radius `max(8, canvas.width * 0.012)`
    - `drawScoreboard()`: display both scores, update each frame
    - _Requirements: 1.3, 9.1, 9.2, 9.3, 6.1, 6.6_

  - [x] 8.4 Implement `Renderer.drawOverlay(state)` for non-playing phases
    - `MODE_SELECTION`: two clickable/keyboard-selectable buttons for single-player and two-player; show error message if no input device (Req 2.5)
    - `PAUSED`: "Paused" text overlay
    - `GAME_OVER`: winner name, final scores, "Play Again" option
    - _Requirements: 2.1, 2.5, 7.2, 7.3, 8.4_

  - [x] 8.5 Implement `Renderer.drawFlash(state)` scoring flash animation
    - When `state.flash.active`, fill the conceding half-canvas with a semi-transparent color
    - Fade or cut at `FLASH_DURATION` (≤ 500 ms)
    - _Requirements: 9.4_

  - [ ]* 8.6 Write unit tests for Renderer sizing
    - Viewport larger than BASE dimensions → canvas scales up maintaining 4:3
    - Viewport smaller than BASE dimensions → canvas stays at minimum 480×360
    - _Requirements: 1.2, 1.4, 1.5_

- [x] 9. Checkpoint — Ensure all renderer and state machine tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement Game Loop and wire all subsystems
  - [x] 10.1 Implement the `tick(timestamp)` function and `requestAnimationFrame` loop
    - Compute `Δt = min(timestamp − lastTimestamp, FRAME_CAP_MS)`
    - When `PLAYING`: call `InputHandler.applyPaddleVelocities`, `AIController.update`, `PhysicsEngine.update`, `StateMachine.checkWinCondition` / `advanceScorePause`
    - Always call `Renderer.draw(state)`
    - Fallback to `setTimeout(tick, 16)` if `requestAnimationFrame` is unavailable
    - _Requirements: 1.3, 2.4_

  - [x] 10.2 Wire event listeners
    - `keydown` / `keyup` → `InputHandler.onKeyDown` / `onKeyUp`; route Escape to `StateMachine`
    - `window.resize` → `Renderer.resize()` (debounced)
    - Mode selection buttons → `StateMachine.transition(state, 'MODE_SELECTED')`
    - "Play Again" button → `StateMachine.transition(state, 'PLAY_AGAIN')`
    - _Requirements: 2.1, 2.2, 2.3, 7.4, 8.1, 8.2_

  - [x] 10.3 Implement canvas 2D context availability check
    - If `canvas.getContext('2d')` returns null, display plain-text error in page body
    - _Requirements: 1.1_

  - [ ]* 10.4 Write integration smoke tests
    - Full game loop: simulate 300 frames with two-player input → no exceptions, canvas context methods called each frame
    - Start-to-win: simulate Player 1 always missing → after 7 scoring events `phase === 'GAME_OVER'` and `winner === 'RIGHT'`
    - Resize during play: fire resize event mid-match → canvas dimensions updated, game continues without reset
    - _Requirements: 1.2, 6.4, 7.1_

- [x] 11. Final checkpoint — Ensure all tests pass
  - Run `npm test` (vitest --run); confirm all unit, property, and integration tests pass. Ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP delivery
- All coordinate calculations use normalized [0, 1] fractions; the Renderer multiplies by canvas dimensions at draw time
- fast-check property tests run a minimum of 100 iterations each and carry the tag comment `// Feature: paddle-game, Property N: <text>`
- Checkpoints at tasks 5, 9, and 11 validate incremental correctness before moving to the next layer
- The `PhysicsEngine.update` method calls `movePaddles`, `moveBall`, `resolveWallCollisions`, `resolvePaddleCollisions`, and `detectScoreEvent` in that order each tick

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["2.1"] },
    { "id": 1, "tasks": ["2.2"] },
    { "id": 2, "tasks": ["3.1", "4.3"] },
    { "id": 3, "tasks": ["3.2", "4.1", "4.4"] },
    { "id": 4, "tasks": ["3.3", "3.4", "3.5", "4.2", "4.5"] },
    { "id": 5, "tasks": ["4.6", "4.7", "4.8"] },
    { "id": 6, "tasks": ["4.9", "4.10", "6.1", "7.1"] },
    { "id": 7, "tasks": ["6.2", "6.3", "7.2", "7.3", "8.1"] },
    { "id": 8, "tasks": ["8.2", "8.3"] },
    { "id": 9, "tasks": ["8.4", "8.5"] },
    { "id": 10, "tasks": ["8.6", "10.1"] },
    { "id": 11, "tasks": ["10.2", "10.3"] },
    { "id": 12, "tasks": ["10.4"] }
  ]
}
```
