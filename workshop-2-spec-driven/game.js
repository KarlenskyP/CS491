// Paddle Game - main module

// Canvas / layout
export const BASE_W = 480;           // minimum canvas width (px)
export const BASE_H = 360;           // minimum canvas height (px)
export const ASPECT_RATIO = 4 / 3;

// Paddle
export const PADDLE_SPEED = 400;           // px/s at BASE_H; scales with canvas height
export const AI_MAX_SPEED = 350;           // px/s at BASE_H
export const AI_ERROR_RANGE = 0.15;        // ±15% of paddle height
export const PADDLE_HEIGHT_NORM = 0.15;    // paddle height = 15% of canvas height (normalized)
export const PADDLE_WIDTH_NORM = 0.015;    // paddle width = 1.5% of canvas width (normalized)

// Ball
export const BALL_INITIAL_SPEED = 300;     // px/s at BASE_W
export const BALL_MAX_SPEED = 600;         // px/s at BASE_W
export const BALL_SPEED_INCREMENT = 0.05;  // 5% per paddle hit
export const BALL_RADIUS_NORM = 0.012;     // ball radius = 1.2% of canvas width (normalized)

// Physics
export const MAX_BOUNCE_ANGLE_DEG = 60;
export const FRAME_CAP_MS = 50;            // max Δt to prevent spiral of death

// Game flow
export const SCORE_PAUSE_DURATION = 1000;  // ms
export const FLASH_DURATION = 500;         // ms
export const WIN_SCORE = 7;

// Factory — returns a fully initialized GameState matching the design document data model
export function createInitialGameState() {
  return {
    phase: 'MODE_SELECTION',
    mode: null,

    ball: {
      position: { x: 0.5, y: 0.5 }, // normalized center
      velocity: { x: 0, y: 0 },
      // radius is computed at draw time from canvas.width
    },

    leftPaddle: {
      x: 0.02,           // normalized left edge (near left wall)
      y: 0.5 - 0.075,    // normalized top edge (vertically centered)
      vy: 0,             // normalized velocity per second
    },

    rightPaddle: {
      x: 1 - 0.02 - 0.015, // normalized left edge (near right wall, accounting for paddle width)
      y: 0.5 - 0.075,
      vy: 0,
    },

    scoreLeft: 0,
    scoreRight: 0,

    scorePauseElapsed: 0, // ms elapsed during SCORE_PAUSE

    flash: {
      active: false,
      side: null,          // 'LEFT' or 'RIGHT'
      elapsed: 0,          // ms since flash started
      duration: FLASH_DURATION,
    },

    winningScore: WIN_SCORE, // 7
    winner: null,
  };
}

// InputHandler — tracks pressed state of game-relevant keys
// Satisfies Requirements: 10.1, 10.2, 10.3, 10.4, 10.5

const TRACKED_KEYS = new Set(['w', 's', 'arrowup', 'arrowdown', 'escape']);

export class InputHandler {
  constructor() {
    this.keys = new Map();
  }

  onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (!TRACKED_KEYS.has(key)) return;
    if (this.keys.get(key)) return; // ignore duplicate keydown (Req 10.3)
    this.keys.set(key, true);
  }

  onKeyUp(event) {
    const key = event.key.toLowerCase();
    this.keys.set(key, false); // Req 10.4
  }

  clearAll() {
    this.keys.clear(); // Req 10.5
  }

  /**
   * Translates current key state into paddle vertical velocities.
   * Writes normalized vy to state.leftPaddle (always) and state.rightPaddle (two-player only).
   * dt is accepted for API consistency but unused — movePaddles applies the time delta.
   * Requirements: 3.1, 3.2, 3.3, 3.4, 3.7, 3.8, 3.9, 8.5
   */
  applyPaddleVelocities(state, dt) {
    if (state.phase !== 'PLAYING') {
      state.leftPaddle.vy = 0;
      if (state.mode === 'TWO_PLAYER') state.rightPaddle.vy = 0;
      return;
    }

    const normSpeed = PADDLE_SPEED / BASE_H;

    // Player One (left paddle): w = up (-), s = down (+); opposing keys cancel (Req 3.8)
    let p1 = 0;
    if (this.keys.get('w')) p1 -= 1;
    if (this.keys.get('s')) p1 += 1;
    state.leftPaddle.vy = p1 * normSpeed;

    // Player Two (right paddle): two-player only; AIController owns it in single-player
    if (state.mode === 'TWO_PLAYER') {
      let p2 = 0;
      if (this.keys.get('arrowup')) p2 -= 1;
      if (this.keys.get('arrowdown')) p2 += 1;
      state.rightPaddle.vy = p2 * normSpeed; // opposing keys cancel (Req 3.9)
    }
  }
}

export class PhysicsEngine {
  /**
   * Applies each paddle's vy to its y position, scaled by dt (ms → seconds),
   * then clamps the paddle to stay fully within the canvas (top edge >= 0,
   * bottom edge <= 1 in normalized units).
   * Requirements: 3.1, 3.2, 3.5, 3.6
   */
  movePaddles(state, dt) {
    const dtSec = dt / 1000;
    const paddleHeightNorm = PADDLE_HEIGHT_NORM;
    for (const paddle of [state.leftPaddle, state.rightPaddle]) {
      paddle.y += paddle.vy * dtSec;
      if (paddle.y < 0) paddle.y = 0;
      const maxY = 1 - paddleHeightNorm;
      if (paddle.y > maxY) paddle.y = maxY;
    }
  }

  /**
   * Advances ball.position by ball.velocity * dt.
   * dt is in milliseconds; velocity is in normalized canvas-fractions per second.
   * Requirements: 5.1
   */
  moveBall(state, dt) {
    const dtSec = dt / 1000;
    state.ball.position.x += state.ball.velocity.x * dtSec;
    state.ball.position.y += state.ball.velocity.y * dtSec;
  }

  /**
   * Reflects the ball's vertical velocity when it contacts the top or bottom
   * wall, and clamps the ball so it sits exactly at the boundary. The ball is
   * treated as a circle of normalized radius BALL_RADIUS_NORM. Only the
   * vertical velocity component changes; horizontal is untouched.
   * Requirements: 5.2
   */
  resolveWallCollisions(state) {
    const r = BALL_RADIUS_NORM;
    const ball = state.ball;
    if (ball.position.y - r <= 0) {
      ball.position.y = r;
      ball.velocity.y = Math.abs(ball.velocity.y);
    } else if (ball.position.y + r >= 1) {
      ball.position.y = 1 - r;
      ball.velocity.y = -Math.abs(ball.velocity.y);
    }
  }

  /**
   * Resolves collisions between the ball and either paddle. On contact the ball
   * is deflected away from the paddle at an angle determined by where it struck
   * the paddle face (center → horizontal, edges → ±MAX_BOUNCE_ANGLE_DEG), its
   * speed is increased by BALL_SPEED_INCREMENT (capped at the normalized
   * BALL_MAX_SPEED), and it is repositioned just outside the paddle surface to
   * avoid re-colliding on the next frame.
   *
   * Overlap is detected with an AABB-vs-circle test and augmented with a swept
   * check along the ball's path this frame (reconstructed from its velocity) so
   * a fast ball cannot tunnel through a thin paddle.
   *
   * All quantities are in normalized canvas-fraction units. The normalized
   * speed cap is BALL_MAX_SPEED / BASE_W.
   *
   * Requirements: 5.3, 5.4, 5.5
   */
  resolvePaddleCollisions(state) {
    const r = BALL_RADIUS_NORM;
    const ball = state.ball;
    const maxSpeed = BALL_MAX_SPEED / BASE_W;
    const maxAngleRad = (MAX_BOUNCE_ANGLE_DEG * Math.PI) / 180;

    // Reconstruct the ball's position at the start of this frame (before moveBall)
    // so we can perform a swept check. dtSec is unknown here, but moveBall advanced
    // position by velocity * dtSec; we approximate the pre-move x by walking back
    // along the velocity for a conservative frame cap. Using FRAME_CAP_MS bounds
    // the longest possible step and guarantees we never miss a crossing.
    const prevX = ball.position.x - ball.velocity.x * (FRAME_CAP_MS / 1000);

    // LEFT paddle: ball must exit rightward. Only consider when moving toward it.
    const left = state.leftPaddle;
    if (ball.velocity.x < 0) {
      const leftFace = left.x + PADDLE_WIDTH_NORM; // right face of left paddle
      const withinY =
        ball.position.y + r >= left.y &&
        ball.position.y - r <= left.y + PADDLE_HEIGHT_NORM;
      // AABB-vs-circle overlap on x, plus swept crossing of the paddle's right face.
      const aabbOverlap =
        ball.position.x - r <= leftFace && ball.position.x + r >= left.x;
      const swept = prevX - r >= leftFace && ball.position.x - r <= leftFace;
      if (withinY && (aabbOverlap || swept)) {
        this._deflect(state, left, +1, maxSpeed, maxAngleRad);
        ball.position.x = leftFace + r;
        return;
      }
    }

    // RIGHT paddle: ball must exit leftward. Only consider when moving toward it.
    const right = state.rightPaddle;
    if (ball.velocity.x > 0) {
      const rightFace = right.x; // left face of right paddle
      const withinY =
        ball.position.y + r >= right.y &&
        ball.position.y - r <= right.y + PADDLE_HEIGHT_NORM;
      const aabbOverlap =
        ball.position.x + r >= rightFace &&
        ball.position.x - r <= right.x + PADDLE_WIDTH_NORM;
      const swept = prevX + r <= rightFace && ball.position.x + r >= rightFace;
      if (withinY && (aabbOverlap || swept)) {
        this._deflect(state, right, -1, maxSpeed, maxAngleRad);
        ball.position.x = rightFace - r;
        return;
      }
    }
  }

  /**
   * Detects whether the ball has exited through the left or right boundary and,
   * if so, awards the point, freezes the ball, enters the SCORE_PAUSE phase, and
   * triggers the flash animation on the half of the canvas belonging to the side
   * that CONCEDED the point.
   *
   * Right boundary exit (ball fully past x = 1): the RIGHT side conceded, so
   * scoreLeft increments and the flash appears on the RIGHT. Left boundary exit
   * (ball fully past x = 0): the LEFT side conceded, so scoreRight increments and
   * the flash appears on the LEFT. The conceded side is recorded in
   * state.lastConcededSide so the ball can relaunch toward it later.
   *
   * Returns the conceded side ('LEFT' | 'RIGHT') or null when no score occurred.
   *
   * Requirements: 5.6, 6.2, 6.3, 6.6
   */
  detectScoreEvent(state) {
    const r = BALL_RADIUS_NORM;
    const ball = state.ball;
    if (ball.position.x - r >= 1) {
      state.scoreLeft += 1;
      ball.velocity = { x: 0, y: 0 };
      state.phase = 'SCORE_PAUSE';
      state.scorePauseElapsed = 0;
      state.flash = { active: true, side: 'RIGHT', elapsed: 0, duration: FLASH_DURATION };
      state.lastConcededSide = 'RIGHT';
      return 'RIGHT';
    }
    if (ball.position.x + r <= 0) {
      state.scoreRight += 1;
      ball.velocity = { x: 0, y: 0 };
      state.phase = 'SCORE_PAUSE';
      state.scorePauseElapsed = 0;
      state.flash = { active: true, side: 'LEFT', elapsed: 0, duration: FLASH_DURATION };
      state.lastConcededSide = 'LEFT';
      return 'LEFT';
    }
    return null;
  }

  /**
   * Applies the deflection response for a paddle hit: computes the bounce angle
   * from the contact offset, increases speed (capped), and writes the new
   * velocity with vx signed by `dirX` (+1 away from the left paddle, −1 away
   * from the right paddle).
   */
  _deflect(state, paddle, dirX, maxSpeed, maxAngleRad) {
    const ball = state.ball;
    const paddleCenterY = paddle.y + PADDLE_HEIGHT_NORM / 2;
    let normalizedOffset =
      (ball.position.y - paddleCenterY) / (PADDLE_HEIGHT_NORM / 2);
    if (normalizedOffset > 1) normalizedOffset = 1;
    if (normalizedOffset < -1) normalizedOffset = -1;

    const exitAngleRad = normalizedOffset * maxAngleRad;

    const speed = Math.hypot(ball.velocity.x, ball.velocity.y);
    let newSpeed = speed;
    if (speed < maxSpeed) {
      newSpeed = Math.min(speed * (1 + BALL_SPEED_INCREMENT), maxSpeed);
    }

    ball.velocity.x = dirX * newSpeed * Math.cos(exitAngleRad);
    ball.velocity.y = newSpeed * Math.sin(exitAngleRad);
  }
}

// AIController — drives the right paddle in single-player mode.
// Satisfies Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6
export class AIController {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.targetOffset = 0;
    this.lastBallDirX = 0;
  }

  /**
   * Updates the right paddle toward the ball each tick in single-player mode.
   *
   * No-op unless the game is actively PLAYING in SINGLE_PLAYER mode (Req 4.1, 4.5).
   * When the ball moves toward the right paddle (velocity.x > 0) the controller
   * re-rolls its positional error on each away→toward direction change (Req 4.4),
   * targets the ball's vertical center plus that offset, clamps the target so the
   * paddle stays fully within the canvas (Req 4.6), and steps toward it at up to
   * the normalized AI max speed (Req 4.2). When the ball moves away the paddle is
   * held stationary (Req 4.3).
   *
   * All quantities are normalized canvas fractions; the normalized AI max speed
   * is AI_MAX_SPEED / BASE_H.
   */
  update(state, dt) {
    if (state.mode !== 'SINGLE_PLAYER' || state.phase !== 'PLAYING') return;

    const ball = state.ball;
    const paddle = state.rightPaddle;

    if (ball.velocity.x > 0) {
      // Re-roll the positional error on an away→toward direction change (Req 4.4).
      if (this.lastBallDirX <= 0) {
        const span = AI_ERROR_RANGE * PADDLE_HEIGHT_NORM; // ±15% of paddle height
        this.targetOffset = (this.rng() * 2 - 1) * span;
      }

      const targetCenterY = ball.position.y + this.targetOffset;
      let targetY = targetCenterY - PADDLE_HEIGHT_NORM / 2;

      // Clamp so the paddle remains fully within the canvas (Req 4.6).
      const maxY = 1 - PADDLE_HEIGHT_NORM;
      if (targetY < 0) targetY = 0;
      if (targetY > maxY) targetY = maxY;

      // Step toward the target at up to the normalized AI max speed (Req 4.2).
      const maxStep = (AI_MAX_SPEED / BASE_H) * (dt / 1000);
      const delta = targetY - paddle.y;
      const step = Math.min(maxStep, Math.abs(delta));
      paddle.y += Math.sign(delta) * step;
    }
    // When ball.velocity.x <= 0 the paddle is held stationary (Req 4.3).

    this.lastBallDirX = Math.sign(ball.velocity.x);
  }
}

// StateMachine — manages GameState.phase transitions.
// Satisfies Requirements: 2.1, 2.2, 2.3, 6.4, 6.5, 7.1, 7.4, 8.1, 8.2, 8.3, 10.5
export class StateMachine {
  /**
   * @param {object} [deps]
   * @param {InputHandler|null} [deps.inputHandler] - cleared on pause / game_over (Req 10.5)
   * @param {PhysicsEngine|null} [deps.physics]     - reserved for ball-launch side effects
   * @param {() => number} [deps.rng]               - injectable RNG for deterministic tests
   */
  constructor({ inputHandler = null, physics = null, rng = Math.random } = {}) {
    this.inputHandler = inputHandler;
    this.physics = physics;
    this.rng = rng;
  }

  /**
   * Resets both paddles to their vertically-centered top-edge position.
   */
  _centerPaddles(state) {
    const centeredY = 0.5 - PADDLE_HEIGHT_NORM / 2;
    state.leftPaddle.y = centeredY;
    state.leftPaddle.vy = 0;
    state.rightPaddle.y = centeredY;
    state.rightPaddle.vy = 0;
  }

  /**
   * Places the ball at center and gives it a launch velocity.
   *
   * towardSide:
   *   'LEFT'      → negative vx (toward the left paddle)
   *   'RIGHT'     → positive vx (toward the right paddle)
   *   undefined   → random side via the injectable rng
   *
   * The launch angle is random in [-45°, +45°] of horizontal. The normalized
   * initial speed is BALL_INITIAL_SPEED / BASE_W.
   */
  launchBall(state, towardSide) {
    state.ball.position = { x: 0.5, y: 0.5 };

    let dirX;
    if (towardSide === 'LEFT') dirX = -1;
    else if (towardSide === 'RIGHT') dirX = +1;
    else dirX = this.rng() < 0.5 ? -1 : +1;

    const maxAngleRad = (45 * Math.PI) / 180;
    const angle = (this.rng() * 2 - 1) * maxAngleRad; // [-45°, +45°]
    const speed = BALL_INITIAL_SPEED / BASE_W;

    state.ball.velocity = {
      x: dirX * speed * Math.cos(angle),
      y: speed * Math.sin(angle),
    };
  }

  /**
   * Convenience: if either side has reached the winning score, drive the
   * GAME_OVER transition. (Req 6.4, 7.1)
   */
  checkWinCondition(state) {
    if (state.scoreLeft >= WIN_SCORE || state.scoreRight >= WIN_SCORE) {
      this.transition(state, 'SCORE_REACHED_7');
    }
  }

  /**
   * Applies an event to the state machine, mutating state.phase (and related
   * fields) only for valid (phase, event) pairs. Invalid pairs are no-ops.
   */
  transition(state, event) {
    switch (event) {
      case 'MODE_SELECTED':
        // Only valid from MODE_SELECTION. Start a fresh match. (Req 2.1, 2.2, 2.3)
        if (state.phase !== 'MODE_SELECTION') return;
        state.scoreLeft = 0;
        state.scoreRight = 0;
        state.winner = null;
        this._centerPaddles(state);
        this.launchBall(state); // random side
        state.phase = 'PLAYING';
        return;

      case 'ESCAPE_PRESSED':
        // Pause toggle round-trip; no-op from any other phase (Req 8.1, 8.2, 8.3)
        if (state.phase === 'PLAYING') {
          state.phase = 'PAUSED';
          if (this.inputHandler) this.inputHandler.clearAll(); // Req 10.5
        } else if (state.phase === 'PAUSED') {
          state.phase = 'PLAYING';
        }
        return;

      case 'BALL_EXITED':
        // detectScoreEvent already sets SCORE_PAUSE; kept available for callers.
        if (state.phase === 'PLAYING') {
          state.phase = 'SCORE_PAUSE';
        }
        return;

      case 'SCORE_TIMER_EXPIRED':
        // Resume play, relaunching toward the side that conceded. (Req 6.5)
        if (state.phase !== 'SCORE_PAUSE') return;
        this.launchBall(state, state.lastConcededSide);
        state.lastConcededSide = null;
        state.phase = 'PLAYING';
        return;

      case 'SCORE_REACHED_7':
        // End the match from active play. (Req 6.4, 7.1, 7.4, 10.5)
        if (state.phase !== 'PLAYING' && state.phase !== 'SCORE_PAUSE') return;
        state.winner = state.scoreLeft >= WIN_SCORE ? 'LEFT' : 'RIGHT';
        state.phase = 'GAME_OVER';
        if (this.inputHandler) this.inputHandler.clearAll(); // Req 10.5
        return;

      case 'PLAY_AGAIN':
        // Return to mode selection with a clean slate. (Req 7.4)
        if (state.phase !== 'GAME_OVER') return;
        state.scoreLeft = 0;
        state.scoreRight = 0;
        state.winner = null;
        state.ball.position = { x: 0.5, y: 0.5 };
        state.ball.velocity = { x: 0, y: 0 };
        this._centerPaddles(state);
        state.phase = 'MODE_SELECTION';
        return;

      default:
        return;
    }
  }
}

// Renderer — owns canvas sizing and (in later tasks) all draw calls.
// Satisfies Requirements: 1.2, 1.4, 1.5

/**
 * Pure sizing math for the canvas. Given a viewport size, computes the canvas
 * pixel dimensions that preserve the 4:3 aspect ratio and never drop below the
 * BASE_W × BASE_H minimum.
 *
 *   scale  = min(viewportW / BASE_W, viewportH / BASE_H)
 *   width  = max(BASE_W, floor(BASE_W * scale))
 *   height = max(BASE_H, floor(BASE_H * scale))
 *
 * Because both dimensions are scaled by the same factor and floored, the ratio
 * stays within floating-point rounding of 4/3, and the max() guards guarantee a
 * minimum of 480×360 (Req 1.2, 1.4, 1.5).
 *
 * @param {number} viewportW
 * @param {number} viewportH
 * @returns {{ width: number, height: number }}
 */
export function computeCanvasSize(viewportW, viewportH) {
  const scale = Math.min(viewportW / BASE_W, viewportH / BASE_H);
  const width = Math.max(BASE_W, Math.floor(BASE_W * scale));
  const height = Math.max(BASE_H, Math.floor(BASE_H * scale));
  return { width, height };
}

/**
 * Returns a debounced wrapper around `fn` that delays invocation until `ms`
 * milliseconds have elapsed since the last call. Used to throttle the window
 * resize handler (wired in task 10.2) to once per 100 ms.
 *
 * @param {Function} fn
 * @param {number} ms
 * @returns {Function}
 */
export function debounce(fn, ms) {
  let timer = null;
  return function debounced(...args) {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, ms);
  };
}

export class Renderer {
  /**
   * @param {HTMLCanvasElement|null} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
  }

  /**
   * Resizes the canvas to fit the current viewport while preserving the 4:3
   * aspect ratio and the 480×360 minimum. No-op in a non-browser/test
   * environment where `window` is undefined. (Req 1.2, 1.4, 1.5)
   */
  resize() {
    if (typeof window === 'undefined' || !this.canvas) return;
    const { width, height } = computeCanvasSize(
      window.innerWidth,
      window.innerHeight
    );
    this.canvas.width = width;
    this.canvas.height = height;
  }

  /**
   * Draws a single frame. Converts normalized game coordinates into pixels using
   * the current canvas dimensions and paints the static scene: a black
   * background, the dashed center line, both paddles, the ball, and the
   * scoreboard. The overlay (start screen / pause / game over) and the scoring
   * flash are layered on top by drawOverlay/drawFlash, which are filled in by
   * tasks 8.4 and 8.5.
   *
   * No-op when no 2D context is available (e.g. tests with a null canvas).
   *
   * Requirements: 1.3, 9.1, 9.2, 9.3, 6.1, 6.6
   */
  draw(state) {
    if (!this.ctx) return;
    this.clearCanvas();
    this.drawCenterLine();
    this.drawPaddle(state.leftPaddle);
    this.drawPaddle(state.rightPaddle);
    this.drawBall(state);
    this.drawScoreboard(state);
    this.drawFlash(state);
    this.drawOverlay(state);
  }

  /** Ball radius in pixels, floored at 8px. (Req 9.1) */
  _ballRadiusPx() {
    return Math.max(8, this.canvas.width * BALL_RADIUS_NORM);
  }

  /** Paddle width in pixels, floored at 10px. (Req 9.2) */
  _paddleWidthPx() {
    return Math.max(10, this.canvas.width * PADDLE_WIDTH_NORM);
  }

  /** Paddle height in pixels, floored at 60px. (Req 9.2) */
  _paddleHeightPx() {
    return Math.max(60, this.canvas.height * PADDLE_HEIGHT_NORM);
  }

  /** Fills the entire canvas with black. (Req 1.3) */
  clearCanvas() {
    const { ctx, canvas } = this;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  /**
   * Draws the white dashed vertical line down the horizontal center of the
   * canvas with a 2px stroke, then resets the dash pattern so it does not leak
   * into later strokes. (Req 1.3)
   */
  drawCenterLine() {
    const { ctx, canvas } = this;
    const x = canvas.width / 2;
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  /**
   * Draws a white filled rectangle for a paddle at its normalized position,
   * sized in pixels from the current canvas dimensions. (Req 9.2)
   */
  drawPaddle(paddle) {
    const { ctx, canvas } = this;
    const px = paddle.x * canvas.width;
    const py = paddle.y * canvas.height;
    ctx.fillStyle = '#fff';
    ctx.fillRect(px, py, this._paddleWidthPx(), this._paddleHeightPx());
  }

  /**
   * Draws the ball as a white filled circle at its normalized position. The ball
   * is hidden on the start screen (MODE_SELECTION) since no match is in
   * progress. (Req 9.1)
   */
  drawBall(state) {
    if (state.phase === 'MODE_SELECTION') return;
    const { ctx, canvas } = this;
    const cx = state.ball.position.x * canvas.width;
    const cy = state.ball.position.y * canvas.height;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx, cy, this._ballRadiusPx(), 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Draws the left and right scores near the top of the canvas, left score to
   * the left of center and right score to the right. Font size scales with
   * canvas height. (Req 6.1, 6.6)
   */
  drawScoreboard(state) {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    const fontPx = Math.floor(h * 0.1);
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.font = `${fontPx}px monospace`;
    ctx.textBaseline = 'top';
    const y = h * 0.05;

    ctx.textAlign = 'right';
    ctx.fillText(String(state.scoreLeft), w / 2 - w * 0.05, y);

    ctx.textAlign = 'left';
    ctx.fillText(String(state.scoreRight), w / 2 + w * 0.05, y);
    ctx.restore();
  }

  /**
   * Draws a single line of centered text. The pixel font size is derived from
   * the canvas height (fontFraction * canvas.height) and the baseline position
   * from yFraction * canvas.height. Text is horizontally and vertically
   * centered. Font is monospace. Used by drawOverlay for all overlay copy.
   *
   * @param {string} text
   * @param {number} yFraction   vertical center of the text, as a fraction of canvas height
   * @param {number} fontFraction font size, as a fraction of canvas height
   * @param {string} color        fill color for the text
   */
  _drawCenteredText(text, yFraction, fontFraction, color) {
    const { ctx, canvas } = this;
    const fontPx = Math.max(1, Math.floor(canvas.height * fontFraction));
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = `${fontPx}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height * yFraction);
    ctx.restore();
  }

  /**
   * Fills the whole canvas with a translucent dark backdrop so overlay text
   * reads clearly over the static scene.
   */
  _drawBackdrop() {
    const { ctx, canvas } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  /**
   * Draws the phase-dependent overlay on top of the static scene. A no-op while
   * the match is active (PLAYING or SCORE_PAUSE) and when no 2D context exists.
   *
   * MODE_SELECTION (Req 2.1, 2.5): title plus the two selectable mode options,
   * and — when state.inputError is truthy — the error message near the bottom in
   * a warning color (no input device available).
   *
   * PAUSED (Req 8.4): translucent backdrop plus a centered "PAUSED" label.
   *
   * GAME_OVER (Req 7.2, 7.3): translucent backdrop, the winner line, the final
   * score, and a "Play Again" prompt.
   */
  drawOverlay(state) {
    if (!this.ctx) return;
    if (state.phase === 'PLAYING' || state.phase === 'SCORE_PAUSE') return;

    if (state.phase === 'MODE_SELECTION') {
      this._drawBackdrop();
      this._drawCenteredText('PADDLE GAME', 0.3, 0.1, '#fff');
      this._drawCenteredText('1 — Single Player', 0.5, 0.05, '#fff');
      this._drawCenteredText('2 — Two Player', 0.6, 0.05, '#fff');
      if (state.inputError) {
        this._drawCenteredText(String(state.inputError), 0.85, 0.045, '#ff5555');
      }
      return;
    }

    if (state.phase === 'PAUSED') {
      this._drawBackdrop();
      this._drawCenteredText('PAUSED', 0.5, 0.1, '#fff');
      return;
    }

    if (state.phase === 'GAME_OVER') {
      this._drawBackdrop();
      const winnerName = state.winner === 'LEFT' ? 'Left Player' : 'Right Player';
      this._drawCenteredText(`${winnerName} Wins!`, 0.35, 0.09, '#fff');
      this._drawCenteredText(`${state.scoreLeft} - ${state.scoreRight}`, 0.5, 0.08, '#fff');
      this._drawCenteredText('Press SPACE to Play Again', 0.65, 0.05, '#fff');
      return;
    }
  }

  /**
   * Draws the scoring flash on the half of the canvas belonging to the side
   * that conceded the point. The flash fades out over its duration (capped at
   * FLASH_DURATION): alpha starts at 0.5 and falls linearly to 0 as
   * state.flash.elapsed approaches state.flash.duration.
   *
   *   alpha = 0.5 * (1 - min(1, elapsed / duration))
   *
   * 'LEFT'  → left half  (0, 0, w/2, h)
   * 'RIGHT' → right half (w/2, 0, w/2, h)
   *
   * No-op when there is no 2D context, when the flash is inactive, or when the
   * flash has finished (elapsed >= duration → alpha 0). A translucent white
   * rgba fill is used so no globalAlpha state leaks into later draws.
   *
   * Requirements: 9.4
   */
  drawFlash(state) {
    if (!this.ctx) return;
    const flash = state.flash;
    if (!flash || !flash.active) return;
    if (flash.side !== 'LEFT' && flash.side !== 'RIGHT') return;

    const duration = flash.duration > 0 ? flash.duration : FLASH_DURATION;
    const progress = Math.min(1, flash.elapsed / duration);
    const alpha = 0.5 * (1 - progress);
    if (alpha <= 0) return; // flash finished — draw nothing

    const { ctx, canvas } = this;
    const halfW = canvas.width / 2;
    const x = flash.side === 'LEFT' ? 0 : halfW;

    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.fillRect(x, 0, halfW, canvas.height);
    ctx.restore();
  }
}

// Game Loop — pure stepable update plus a thin requestAnimationFrame wrapper.
// Satisfies Requirements: 1.3, 2.4

/**
 * Performs ONE logical update tick (no rendering).
 *
 * @param {object} state - the shared GameState
 * @param {number} dt - delta time in milliseconds for this tick
 * @param {object} deps - { input, physics, ai, stateMachine }
 *
 * Behavior by phase:
 *   PLAYING:     input → ai → paddle/ball movement → collisions → score → win check
 *   SCORE_PAUSE: accumulate scorePauseElapsed; when it reaches SCORE_PAUSE_DURATION,
 *                relaunch via the state machine (unless the match has already been won)
 *   other:       no physics
 *
 * Regardless of phase, an active flash animation is advanced every tick and
 * deactivated once its elapsed time reaches its duration.
 *
 * Requirements: 1.3, 2.4
 */
export function stepGame(state, dt, deps) {
  const { input, physics, ai, stateMachine } = deps;

  if (state.phase === 'PLAYING') {
    input.applyPaddleVelocities(state, dt);
    ai.update(state, dt);
    physics.movePaddles(state, dt);
    physics.moveBall(state, dt);
    physics.resolveWallCollisions(state);
    physics.resolvePaddleCollisions(state);
    physics.detectScoreEvent(state);
    stateMachine.checkWinCondition(state);
  } else if (state.phase === 'SCORE_PAUSE') {
    state.scorePauseElapsed += dt;
    if (state.scorePauseElapsed >= SCORE_PAUSE_DURATION) {
      // Only resume if the match has not already been decided. checkWinCondition
      // (run on the scoring tick) would have moved us to GAME_OVER already, but
      // guard defensively so a won match never relaunches the ball.
      if (state.scoreLeft < WIN_SCORE && state.scoreRight < WIN_SCORE) {
        stateMachine.transition(state, 'SCORE_TIMER_EXPIRED');
      }
    }
  }

  // Advance the scoring flash every tick, regardless of phase.
  if (state.flash && state.flash.active) {
    state.flash.elapsed += dt;
    if (state.flash.elapsed >= state.flash.duration) {
      state.flash.active = false;
    }
  }
}

/**
 * Resolves the frame-scheduling function. Prefers requestAnimationFrame when
 * available (browser), otherwise falls back to a ~60fps setTimeout per the
 * design's rAF fallback. Returns a function with the rAF signature
 * (fn => handle).
 */
function defaultRequestFrame(fn) {
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(fn);
  }
  return setTimeout(() => fn(Date.now()), 16);
}

/**
 * Builds a game-loop controller around a shared state, subsystem deps, and a
 * renderer. Each frame computes a capped delta time, runs one stepGame tick,
 * draws the frame, and schedules the next.
 *
 * @param {object} state - the shared GameState
 * @param {object} deps - { input, physics, ai, stateMachine } passed to stepGame
 * @param {object} renderer - object with a draw(state) method
 * @param {object} [opts]
 * @param {(fn: (ts: number) => void) => any} [opts.requestFrame] - frame scheduler
 *        (default: requestAnimationFrame, else a setTimeout fallback)
 * @returns {{ start: () => void, stop: () => void, tick: (timestamp: number) => void }}
 *
 * Requirements: 1.3, 2.4
 */
export function createGameLoop(state, deps, renderer, { requestFrame } = {}) {
  const schedule = requestFrame || defaultRequestFrame;

  let lastTimestamp = null;
  let running = false;
  let frameHandle = null;

  function tick(timestamp) {
    const ts = typeof timestamp === 'number' ? timestamp : 0;
    // First frame has no previous timestamp → dt = 0. Otherwise cap the gap.
    const dt =
      lastTimestamp === null
        ? 0
        : Math.min(ts - lastTimestamp, FRAME_CAP_MS);
    lastTimestamp = ts;

    stepGame(state, dt, deps);
    renderer.draw(state);
  }

  function frame(timestamp) {
    if (!running) return;
    tick(timestamp);
    frameHandle = schedule(frame);
  }

  function start() {
    if (running) return;
    running = true;
    lastTimestamp = null; // ensure the first frame after start has dt = 0
    frameHandle = schedule(frame);
  }

  function stop() {
    running = false;
    if (frameHandle != null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(frameHandle);
      }
      clearTimeout(frameHandle);
      frameHandle = null;
    }
  }

  return { start, stop, tick };
}

// -----------------------------------------------------------------------------
// Browser bootstrap — wires DOM event listeners and starts the game loop.
// -----------------------------------------------------------------------------

/**
 * Constructs all subsystems, wires DOM event listeners, and starts the game
 * loop. Accepts injectable `doc` and `win` so the wiring can be exercised in
 * tests with fake document/window objects (no real browser required).
 *
 * Keyboard routing:
 *   - Escape           → StateMachine 'ESCAPE_PRESSED' (pause toggle)
 *   - '1' / '2'        → during MODE_SELECTION, pick mode then 'MODE_SELECTED'
 *   - ' ' (Space)      → during GAME_OVER, 'PLAY_AGAIN'
 *   - everything else  → forwarded to InputHandler.onKeyDown
 *   - ArrowUp/ArrowDown/Space call preventDefault to stop page scroll
 *
 * @param {Document} [doc=document]
 * @param {Window}   [win=window]
 * @returns {{ state, input, physics, ai, stateMachine, renderer, loop }|undefined}
 *          Returns undefined when the canvas element is missing.
 *
 * Requirements: 2.1, 2.2, 2.3, 7.4, 8.1, 8.2
 */
/**
 * Appends a plain-text error message to the page body explaining that the
 * browser could not provide an HTML5 canvas 2D context, so the game cannot
 * run. Defensive by design: it is a no-op when `doc` lacks `createElement` or a
 * `body`, so tests with minimal fake documents never throw.
 *
 * @param {Document} doc
 */
function showCanvasContextError(doc) {
  if (!doc || typeof doc.createElement !== 'function' || !doc.body) return;
  const msg = doc.createElement('p');
  msg.textContent =
    'Unable to initialize the game: your browser does not support the HTML5 canvas 2D context.';
  doc.body.appendChild(msg);
}

export function initGame(doc = document, win = window) {
  const canvas = doc.getElementById('game');
  if (!canvas) return; // nothing to render into — bail out early

  const state = createInitialGameState();
  const input = new InputHandler();
  const physics = new PhysicsEngine();
  const ai = new AIController();
  const renderer = new Renderer(canvas);

  // The game cannot render without a 2D context (getContext('2d') returned
  // null). Show a plain-text error in the page body and bail out before wiring
  // any listeners or starting the loop. (Req 1.1 — Error Handling: canvas 2D
  // context unavailable.)
  if (!renderer.ctx) {
    showCanvasContextError(doc);
    return;
  }

  const stateMachine = new StateMachine({ inputHandler: input });

  // Size the canvas once up front.
  renderer.resize();

  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', ' ']);

  win.addEventListener('keydown', (e) => {
    // Prevent the page from scrolling on arrow keys / space.
    if (SCROLL_KEYS.has(e.key) && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }

    if (e.key === 'Escape') {
      stateMachine.transition(state, 'ESCAPE_PRESSED');
      return;
    }

    if (state.phase === 'MODE_SELECTION') {
      if (e.key === '1') {
        state.mode = 'SINGLE_PLAYER';
        stateMachine.transition(state, 'MODE_SELECTED');
        return;
      }
      if (e.key === '2') {
        state.mode = 'TWO_PLAYER';
        stateMachine.transition(state, 'MODE_SELECTED');
        return;
      }
    }

    if (state.phase === 'GAME_OVER' && e.key === ' ') {
      stateMachine.transition(state, 'PLAY_AGAIN');
      return;
    }

    // Otherwise forward to the input handler (movement keys, etc.).
    input.onKeyDown(e);
  });

  win.addEventListener('keyup', (e) => input.onKeyUp(e));

  win.addEventListener('resize', debounce(() => renderer.resize(), 100));

  const loop = createGameLoop(state, { input, physics, ai, stateMachine }, renderer);
  loop.start();

  return { state, input, physics, ai, stateMachine, renderer, loop };
}

// Auto-start only in a real browser environment.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  // Defer to DOMContentLoaded if the DOM isn't ready yet.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initGame());
  } else {
    initGame();
  }
}
