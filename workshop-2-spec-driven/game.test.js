// Paddle Game - unit, property, and integration tests
import { describe, it, expect } from 'vitest';
import {
  InputHandler,
  PhysicsEngine,
  AIController,
  StateMachine,
  createInitialGameState,
  PADDLE_SPEED,
  AI_MAX_SPEED,
  AI_ERROR_RANGE,
  BASE_H,
  BASE_W,
  PADDLE_HEIGHT_NORM,
  PADDLE_WIDTH_NORM,
  BALL_RADIUS_NORM,
  BALL_MAX_SPEED,
  BALL_SPEED_INCREMENT,
  BALL_INITIAL_SPEED,
  FLASH_DURATION,
  WIN_SCORE,
  computeCanvasSize,
  debounce,
  Renderer,
  ASPECT_RATIO,
  stepGame,
  createGameLoop,
  SCORE_PAUSE_DURATION,
  FRAME_CAP_MS,
  initGame,
} from './game.js';

const NORM_SPEED = PADDLE_SPEED / BASE_H;

function playingState(mode) {
  const state = createInitialGameState();
  state.phase = 'PLAYING';
  state.mode = mode;
  return state;
}

function press(handler, ...keys) {
  for (const k of keys) handler.keys.set(k, true);
}

describe('InputHandler.applyPaddleVelocities', () => {
  it('moves Player One up when W is pressed', () => {
    const handler = new InputHandler();
    const state = playingState('SINGLE_PLAYER');
    press(handler, 'w');
    handler.applyPaddleVelocities(state);
    expect(state.leftPaddle.vy).toBe(-NORM_SPEED);
  });

  it('moves Player One down when S is pressed', () => {
    const handler = new InputHandler();
    const state = playingState('SINGLE_PLAYER');
    press(handler, 's');
    handler.applyPaddleVelocities(state);
    expect(state.leftPaddle.vy).toBe(NORM_SPEED);
  });

  it('cancels Player One velocity when W and S are both pressed (Req 3.8)', () => {
    const handler = new InputHandler();
    const state = playingState('SINGLE_PLAYER');
    press(handler, 'w', 's');
    handler.applyPaddleVelocities(state);
    expect(state.leftPaddle.vy).toBe(0);
  });

  it('moves Player Two with arrow keys in two-player mode', () => {
    const handler = new InputHandler();
    const up = playingState('TWO_PLAYER');
    press(handler, 'arrowup');
    handler.applyPaddleVelocities(up);
    expect(up.rightPaddle.vy).toBe(-NORM_SPEED);

    const handler2 = new InputHandler();
    const down = playingState('TWO_PLAYER');
    press(handler2, 'arrowdown');
    handler2.applyPaddleVelocities(down);
    expect(down.rightPaddle.vy).toBe(NORM_SPEED);
  });

  it('cancels Player Two velocity when ArrowUp and ArrowDown both pressed (Req 3.9)', () => {
    const handler = new InputHandler();
    const state = playingState('TWO_PLAYER');
    press(handler, 'arrowup', 'arrowdown');
    handler.applyPaddleVelocities(state);
    expect(state.rightPaddle.vy).toBe(0);
  });

  it('does not set right paddle vy from input in single-player mode', () => {
    const handler = new InputHandler();
    const state = playingState('SINGLE_PLAYER');
    state.rightPaddle.vy = 0.123; // owned by AIController
    press(handler, 'arrowup', 'arrowdown');
    handler.applyPaddleVelocities(state);
    expect(state.rightPaddle.vy).toBe(0.123); // untouched
  });

  it('zeroes velocities and returns when not PLAYING (Req 8.5)', () => {
    const handler = new InputHandler();
    const state = createInitialGameState(); // phase MODE_SELECTION
    state.mode = 'TWO_PLAYER';
    state.leftPaddle.vy = 0.5;
    state.rightPaddle.vy = 0.5;
    press(handler, 'w', 'arrowup');
    handler.applyPaddleVelocities(state);
    expect(state.leftPaddle.vy).toBe(0);
    expect(state.rightPaddle.vy).toBe(0);
  });
});

describe('PhysicsEngine.movePaddles', () => {
  it('moves a paddle according to its vy and dt', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.leftPaddle.y = 0.5;
    state.leftPaddle.vy = 0.2; // normalized per second
    state.rightPaddle.vy = 0;
    engine.movePaddles(state, 1000); // 1 second
    expect(state.leftPaddle.y).toBeCloseTo(0.7, 10);
  });

  it('clamps the paddle top edge to y >= 0 (Req 3.5)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.leftPaddle.y = 0.05;
    state.leftPaddle.vy = -1; // moving up fast
    engine.movePaddles(state, 1000);
    expect(state.leftPaddle.y).toBe(0);
  });

  it('clamps the paddle bottom edge to y + height <= 1 (Req 3.6)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.rightPaddle.y = 0.9;
    state.rightPaddle.vy = 1; // moving down fast
    engine.movePaddles(state, 1000);
    expect(state.rightPaddle.y).toBe(1 - PADDLE_HEIGHT_NORM);
  });
});

describe('PhysicsEngine.resolveWallCollisions', () => {
  it('reflects velocity downward and clamps at top edge, leaving vx unchanged (Req 5.2)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.ball.position = { x: 0.5, y: BALL_RADIUS_NORM - 0.005 }; // top edge crossed 0
    state.ball.velocity = { x: 0.3, y: -0.4 }; // moving up
    engine.resolveWallCollisions(state);
    expect(state.ball.velocity.y).toBe(0.4); // now downward (positive)
    expect(state.ball.velocity.x).toBe(0.3); // unchanged
    expect(state.ball.position.y).toBe(BALL_RADIUS_NORM); // clamped to boundary
  });

  it('reflects velocity upward and clamps at bottom edge, leaving vx unchanged (Req 5.2)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.ball.position = { x: 0.5, y: 1 - BALL_RADIUS_NORM + 0.005 }; // bottom edge crossed 1
    state.ball.velocity = { x: -0.25, y: 0.5 }; // moving down
    engine.resolveWallCollisions(state);
    expect(state.ball.velocity.y).toBe(-0.5); // now upward (negative)
    expect(state.ball.velocity.x).toBe(-0.25); // unchanged
    expect(state.ball.position.y).toBe(1 - BALL_RADIUS_NORM); // clamped to boundary
  });

  it('leaves the ball untouched when away from both walls', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.ball.position = { x: 0.5, y: 0.5 };
    state.ball.velocity = { x: 0.3, y: 0.2 };
    engine.resolveWallCollisions(state);
    expect(state.ball.position.y).toBe(0.5);
    expect(state.ball.velocity.x).toBe(0.3);
    expect(state.ball.velocity.y).toBe(0.2);
  });
});

describe('PhysicsEngine.resolvePaddleCollisions', () => {
  const NORM_MAX = BALL_MAX_SPEED / BASE_W;

  // Places the ball just touching the right face of the left paddle at a given
  // vertical position, moving leftward at the given speed.
  function ballAtLeftPaddle(state, y, speed) {
    const p = state.leftPaddle;
    const face = p.x + PADDLE_WIDTH_NORM;
    state.ball.position = { x: face + BALL_RADIUS_NORM - 0.001, y };
    state.ball.velocity = { x: -speed, y: 0 };
  }

  it('deflects the ball rightward with vy ≈ 0 on a center hit of the left paddle (Req 5.3)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    const centerY = state.leftPaddle.y + PADDLE_HEIGHT_NORM / 2;
    ballAtLeftPaddle(state, centerY, 0.3);
    engine.resolvePaddleCollisions(state);
    expect(state.ball.velocity.x).toBeGreaterThan(0);
    expect(state.ball.velocity.y).toBeCloseTo(0, 10);
  });

  it('deflects upward (−60°) on a top-edge hit of the left paddle (Req 5.4)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    const topY = state.leftPaddle.y; // offset = -1
    ballAtLeftPaddle(state, topY, 0.3);
    engine.resolvePaddleCollisions(state);
    const angleDeg =
      (Math.atan2(state.ball.velocity.y, state.ball.velocity.x) * 180) / Math.PI;
    expect(angleDeg).toBeCloseTo(-60, 5);
    expect(state.ball.velocity.y).toBeLessThan(0); // moving up
    expect(state.ball.velocity.x).toBeGreaterThan(0);
  });

  it('deflects downward (+60°) on a bottom-edge hit of the left paddle (Req 5.4)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    const bottomY = state.leftPaddle.y + PADDLE_HEIGHT_NORM; // offset = +1
    ballAtLeftPaddle(state, bottomY, 0.3);
    engine.resolvePaddleCollisions(state);
    const angleDeg =
      (Math.atan2(state.ball.velocity.y, state.ball.velocity.x) * 180) / Math.PI;
    expect(angleDeg).toBeCloseTo(60, 5);
    expect(state.ball.velocity.y).toBeGreaterThan(0); // moving down
    expect(state.ball.velocity.x).toBeGreaterThan(0);
  });

  it('increases speed by 5% when below the cap (Req 5.5)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    const centerY = state.leftPaddle.y + PADDLE_HEIGHT_NORM / 2;
    const speed = 0.3;
    ballAtLeftPaddle(state, centerY, speed);
    engine.resolvePaddleCollisions(state);
    const newSpeed = Math.hypot(
      state.ball.velocity.x,
      state.ball.velocity.y
    );
    expect(newSpeed).toBeCloseTo(speed * (1 + BALL_SPEED_INCREMENT), 10);
  });

  it('caps the ball speed at BALL_MAX_SPEED / BASE_W (Req 5.5)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    const centerY = state.leftPaddle.y + PADDLE_HEIGHT_NORM / 2;
    // Start just below the cap so a 5% bump would exceed it.
    const speed = NORM_MAX * 0.98;
    ballAtLeftPaddle(state, centerY, speed);
    engine.resolvePaddleCollisions(state);
    const newSpeed = Math.hypot(
      state.ball.velocity.x,
      state.ball.velocity.y
    );
    expect(newSpeed).toBeLessThanOrEqual(NORM_MAX + 1e-12);
    expect(newSpeed).toBeCloseTo(NORM_MAX, 10);
  });

  it('deflects the ball leftward on a hit of the right paddle (Req 5.3)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    const p = state.rightPaddle;
    const centerY = p.y + PADDLE_HEIGHT_NORM / 2;
    state.ball.position = { x: p.x - BALL_RADIUS_NORM + 0.001, y: centerY };
    state.ball.velocity = { x: 0.3, y: 0 };
    engine.resolvePaddleCollisions(state);
    expect(state.ball.velocity.x).toBeLessThan(0);
    expect(state.ball.velocity.y).toBeCloseTo(0, 10);
  });

  it('leaves the ball untouched when it misses the paddle vertically', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    const p = state.leftPaddle;
    const face = p.x + PADDLE_WIDTH_NORM;
    // Vertically far below the paddle.
    state.ball.position = { x: face + BALL_RADIUS_NORM - 0.001, y: 0.95 };
    state.ball.velocity = { x: -0.3, y: 0 };
    engine.resolvePaddleCollisions(state);
    expect(state.ball.velocity.x).toBe(-0.3);
    expect(state.ball.velocity.y).toBe(0);
  });
});

describe('PhysicsEngine.detectScoreEvent', () => {
  it('awards the left player and flashes RIGHT when the ball exits the right boundary (Req 6.2, 9.4)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.ball.position = { x: 1 + BALL_RADIUS_NORM + 0.001, y: 0.5 };
    state.ball.velocity = { x: 0.4, y: 0.1 };

    const result = engine.detectScoreEvent(state);

    expect(result).toBe('RIGHT');
    expect(state.scoreLeft).toBe(1);
    expect(state.scoreRight).toBe(0);
    expect(state.phase).toBe('SCORE_PAUSE');
    expect(state.scorePauseElapsed).toBe(0);
    expect(state.ball.velocity).toEqual({ x: 0, y: 0 });
    expect(state.flash).toEqual({
      active: true,
      side: 'RIGHT',
      elapsed: 0,
      duration: FLASH_DURATION,
    });
    expect(state.lastConcededSide).toBe('RIGHT');
  });

  it('awards the right player and flashes LEFT when the ball exits the left boundary (Req 6.3, 9.4)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.ball.position = { x: -BALL_RADIUS_NORM - 0.001, y: 0.5 };
    state.ball.velocity = { x: -0.4, y: -0.1 };

    const result = engine.detectScoreEvent(state);

    expect(result).toBe('LEFT');
    expect(state.scoreRight).toBe(1);
    expect(state.scoreLeft).toBe(0);
    expect(state.phase).toBe('SCORE_PAUSE');
    expect(state.scorePauseElapsed).toBe(0);
    expect(state.ball.velocity).toEqual({ x: 0, y: 0 });
    expect(state.flash).toEqual({
      active: true,
      side: 'LEFT',
      elapsed: 0,
      duration: FLASH_DURATION,
    });
    expect(state.lastConcededSide).toBe('LEFT');
  });

  it('returns null and changes nothing when the ball is in bounds (Req 5.6)', () => {
    const engine = new PhysicsEngine();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.ball.position = { x: 0.5, y: 0.5 };
    state.ball.velocity = { x: 0.4, y: 0.1 };

    const result = engine.detectScoreEvent(state);

    expect(result).toBeNull();
    expect(state.scoreLeft).toBe(0);
    expect(state.scoreRight).toBe(0);
    expect(state.phase).toBe('PLAYING');
    expect(state.ball.velocity).toEqual({ x: 0.4, y: 0.1 });
    expect(state.flash.active).toBe(false);
    expect(state.lastConcededSide).toBeUndefined();
  });
});

describe('AIController.update', () => {
  const NORM_AI_SPEED = AI_MAX_SPEED / BASE_H;

  function singlePlayerPlaying() {
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.mode = 'SINGLE_PLAYER';
    return state;
  }

  it('does not move the right paddle when the ball is moving away (vx <= 0) (Req 4.3)', () => {
    const ai = new AIController(() => 0.5);
    const state = singlePlayerPlaying();
    state.rightPaddle.y = 0.4;
    state.ball.position = { x: 0.5, y: 0.1 };
    state.ball.velocity = { x: -0.3, y: 0 };
    ai.update(state, 16);
    expect(state.rightPaddle.y).toBe(0.4);
  });

  it('does not move the right paddle when mode is not SINGLE_PLAYER (Req 4.1)', () => {
    const ai = new AIController(() => 0.5);
    const state = singlePlayerPlaying();
    state.mode = 'TWO_PLAYER';
    state.rightPaddle.y = 0.4;
    state.ball.velocity = { x: 0.3, y: 0 };
    ai.update(state, 16);
    expect(state.rightPaddle.y).toBe(0.4);
  });

  it('does not move the right paddle when phase is not PLAYING (Req 4.5)', () => {
    const ai = new AIController(() => 0.5);
    const state = singlePlayerPlaying();
    state.phase = 'PAUSED';
    state.rightPaddle.y = 0.4;
    state.ball.velocity = { x: 0.3, y: 0 };
    ai.update(state, 16);
    expect(state.rightPaddle.y).toBe(0.4);
  });

  it('clamps the target so the paddle top edge stays >= 0 when ball is near the top (Req 4.6)', () => {
    // rng = 0.5 → offset = 0 (center of range); ball at very top drives target negative.
    const ai = new AIController(() => 0.5);
    const state = singlePlayerPlaying();
    state.rightPaddle.y = 0.2;
    state.ball.position = { x: 0.5, y: 0.0 };
    state.ball.velocity = { x: 0.3, y: 0 };
    // Large dt so the paddle can reach the (clamped) target in one step.
    ai.update(state, 100000);
    expect(state.rightPaddle.y).toBeGreaterThanOrEqual(0);
    expect(state.rightPaddle.y).toBe(0);
  });

  it('clamps the target so the paddle bottom edge stays <= 1 when ball is near the bottom (Req 4.6)', () => {
    const ai = new AIController(() => 0.5);
    const state = singlePlayerPlaying();
    state.rightPaddle.y = 0.5;
    state.ball.position = { x: 0.5, y: 1.0 };
    state.ball.velocity = { x: 0.3, y: 0 };
    ai.update(state, 100000);
    const maxY = 1 - PADDLE_HEIGHT_NORM;
    expect(state.rightPaddle.y).toBeLessThanOrEqual(maxY);
    expect(state.rightPaddle.y).toBe(maxY);
  });

  it('moves the right paddle toward the ball center, bounded by the max speed step (Req 4.2)', () => {
    // rng = 0.5 → offset = 0, so the target center equals the ball's y.
    const ai = new AIController(() => 0.5);
    const state = singlePlayerPlaying();
    state.rightPaddle.y = 0.2;
    state.ball.position = { x: 0.5, y: 0.9 }; // far below current paddle
    state.ball.velocity = { x: 0.3, y: 0 };
    const dt = 16;
    const before = state.rightPaddle.y;
    ai.update(state, dt);
    const moved = state.rightPaddle.y - before;
    const maxStep = NORM_AI_SPEED * (dt / 1000);
    // Moves downward (toward the ball) and never exceeds the max speed step.
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(maxStep + 1e-12);
    expect(moved).toBeCloseTo(maxStep, 10);
  });

  it('re-rolls the positional offset on an away→toward direction change (Req 4.4)', () => {
    // rng = 1 → offset = +AI_ERROR_RANGE * PADDLE_HEIGHT_NORM (max positive).
    const ai = new AIController(() => 1);
    const state = singlePlayerPlaying();
    state.ball.velocity = { x: 0.3, y: 0 };
    ai.update(state, 16);
    expect(ai.targetOffset).toBeCloseTo(AI_ERROR_RANGE * PADDLE_HEIGHT_NORM, 10);
  });
});

describe('StateMachine.transition', () => {
  const NORM_INITIAL_SPEED = BALL_INITIAL_SPEED / BASE_W;

  function machine(overrides = {}) {
    // Deterministic rng (0.5) → random-side launch picks RIGHT (0.5 is not < 0.5)
    // and a 0° launch angle, keeping tests predictable.
    return new StateMachine({ rng: () => 0.5, ...overrides });
  }

  it('MODE_SELECTED: MODE_SELECTION → PLAYING, resets scores and launches the ball (Req 2.1)', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.scoreLeft = 3;
    state.scoreRight = 5;
    sm.transition(state, 'MODE_SELECTED');

    expect(state.phase).toBe('PLAYING');
    expect(state.scoreLeft).toBe(0);
    expect(state.scoreRight).toBe(0);
    expect(state.winner).toBeNull();
    // Ball launched from center with correct normalized speed magnitude.
    expect(state.ball.position).toEqual({ x: 0.5, y: 0.5 });
    const speed = Math.hypot(state.ball.velocity.x, state.ball.velocity.y);
    expect(speed).toBeCloseTo(NORM_INITIAL_SPEED, 10);
  });

  it('MODE_SELECTED is a no-op from any phase other than MODE_SELECTION', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    sm.transition(state, 'MODE_SELECTED');
    expect(state.phase).toBe('PLAYING');
  });

  it('ESCAPE_PRESSED toggles PLAYING ↔ PAUSED and clears input on pause (Req 8.1, 8.2, 10.5)', () => {
    const cleared = [];
    const inputHandler = { clearAll: () => cleared.push(true) };
    const sm = machine({ inputHandler });
    const state = createInitialGameState();
    state.phase = 'PLAYING';

    sm.transition(state, 'ESCAPE_PRESSED');
    expect(state.phase).toBe('PAUSED');
    expect(cleared.length).toBe(1);

    sm.transition(state, 'ESCAPE_PRESSED');
    expect(state.phase).toBe('PLAYING');
    expect(cleared.length).toBe(1); // no clear on resume
  });

  it('ESCAPE_PRESSED is a no-op from GAME_OVER (Req 8.3)', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'GAME_OVER';
    sm.transition(state, 'ESCAPE_PRESSED');
    expect(state.phase).toBe('GAME_OVER');
  });

  it('ESCAPE_PRESSED is a no-op from SCORE_PAUSE (Req 8.3)', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'SCORE_PAUSE';
    sm.transition(state, 'ESCAPE_PRESSED');
    expect(state.phase).toBe('SCORE_PAUSE');
  });

  it('BALL_EXITED: PLAYING → SCORE_PAUSE, no-op otherwise', () => {
    const sm = machine();
    const playing = createInitialGameState();
    playing.phase = 'PLAYING';
    sm.transition(playing, 'BALL_EXITED');
    expect(playing.phase).toBe('SCORE_PAUSE');

    const paused = createInitialGameState();
    paused.phase = 'PAUSED';
    sm.transition(paused, 'BALL_EXITED');
    expect(paused.phase).toBe('PAUSED');
  });

  it('SCORE_TIMER_EXPIRED: SCORE_PAUSE → PLAYING, relaunches toward conceded side (Req 6.5)', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'SCORE_PAUSE';
    state.lastConcededSide = 'LEFT';
    sm.transition(state, 'SCORE_TIMER_EXPIRED');

    expect(state.phase).toBe('PLAYING');
    expect(state.ball.velocity.x).toBeLessThan(0); // toward LEFT
    expect(state.lastConcededSide).toBeNull();
  });

  it('SCORE_TIMER_EXPIRED relaunches toward RIGHT when the right side conceded', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'SCORE_PAUSE';
    state.lastConcededSide = 'RIGHT';
    sm.transition(state, 'SCORE_TIMER_EXPIRED');
    expect(state.ball.velocity.x).toBeGreaterThan(0); // toward RIGHT
  });

  it('SCORE_REACHED_7 sets winner LEFT when scoreLeft hit the cap (Req 7.1)', () => {
    const cleared = [];
    const inputHandler = { clearAll: () => cleared.push(true) };
    const sm = machine({ inputHandler });
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.scoreLeft = WIN_SCORE;
    state.scoreRight = 3;
    sm.transition(state, 'SCORE_REACHED_7');

    expect(state.phase).toBe('GAME_OVER');
    expect(state.winner).toBe('LEFT');
    expect(cleared.length).toBe(1); // Req 10.5
  });

  it('SCORE_REACHED_7 sets winner RIGHT when scoreRight hit the cap (Req 7.1)', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.scoreLeft = 2;
    state.scoreRight = WIN_SCORE;
    sm.transition(state, 'SCORE_REACHED_7');
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winner).toBe('RIGHT');
  });

  it('PLAY_AGAIN: GAME_OVER → MODE_SELECTION with scores reset (Req 7.4)', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'GAME_OVER';
    state.scoreLeft = WIN_SCORE;
    state.scoreRight = 4;
    state.winner = 'LEFT';
    state.ball.velocity = { x: 0.3, y: 0.2 };
    sm.transition(state, 'PLAY_AGAIN');

    expect(state.phase).toBe('MODE_SELECTION');
    expect(state.scoreLeft).toBe(0);
    expect(state.scoreRight).toBe(0);
    expect(state.winner).toBeNull();
    expect(state.ball.position).toEqual({ x: 0.5, y: 0.5 });
    expect(state.ball.velocity).toEqual({ x: 0, y: 0 });
  });

  it('checkWinCondition triggers GAME_OVER when a score reaches the cap (Req 6.4, 7.1)', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.scoreLeft = WIN_SCORE;
    sm.checkWinCondition(state);
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winner).toBe('LEFT');
  });

  it('checkWinCondition does nothing below the cap', () => {
    const sm = machine();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    state.scoreLeft = WIN_SCORE - 1;
    state.scoreRight = WIN_SCORE - 1;
    sm.checkWinCondition(state);
    expect(state.phase).toBe('PLAYING');
  });
});

describe('computeCanvasSize', () => {
  it('scales up maintaining 4:3 when the viewport is much larger than base', () => {
    const { width, height } = computeCanvasSize(1920, 1080);
    expect(width).toBeGreaterThanOrEqual(BASE_W);
    expect(height).toBeGreaterThanOrEqual(BASE_H);
    // Scaled up beyond the minimum for a large viewport.
    expect(width).toBeGreaterThan(BASE_W);
    expect(height).toBeGreaterThan(BASE_H);
    expect(width / height).toBeCloseTo(ASPECT_RATIO, 2);
  });

  it('stays at the minimum 480x360 when the viewport is smaller than base', () => {
    const { width, height } = computeCanvasSize(320, 240);
    expect(width).toBe(BASE_W);
    expect(height).toBe(BASE_H);
  });

  it('stays at the minimum when the viewport exactly matches base', () => {
    const { width, height } = computeCanvasSize(BASE_W, BASE_H);
    expect(width).toBe(BASE_W);
    expect(height).toBe(BASE_H);
  });

  it('holds width >= 480, height >= 360 and ratio ~= 4/3 across arbitrary viewports', () => {
    const viewports = [
      [800, 600],
      [1280, 720],
      [2560, 1440],
      [1000, 2000],
      [3000, 500],
      [640, 480],
    ];
    for (const [vw, vh] of viewports) {
      const { width, height } = computeCanvasSize(vw, vh);
      expect(width).toBeGreaterThanOrEqual(BASE_W);
      expect(height).toBeGreaterThanOrEqual(BASE_H);
      expect(width / height).toBeCloseTo(ASPECT_RATIO, 1);
    }
  });
});

describe('Renderer', () => {
  it('is safe to instantiate with a null canvas and draw() is a no-op', () => {
    const renderer = new Renderer(null);
    expect(renderer.canvas).toBeNull();
    expect(renderer.ctx).toBeNull();
    expect(() => renderer.draw(createInitialGameState())).not.toThrow();
  });

  it('obtains a 2D context from a provided canvas', () => {
    const fakeCtx = {};
    const fakeCanvas = { getContext: (type) => (type === '2d' ? fakeCtx : null) };
    const renderer = new Renderer(fakeCanvas);
    expect(renderer.ctx).toBe(fakeCtx);
  });
});

describe('Renderer.draw (static elements)', () => {
  // A mock 2D context that records every method call and property assignment.
  function makeMockCtx() {
    const calls = [];
    const fillStyles = [];
    const dashes = [];
    const lineWidths = [];
    const fonts = [];
    const ctx = {
      calls,
      fillStyles,
      dashes,
      lineWidths,
      fonts,
      set fillStyle(v) {
        fillStyles.push(v);
        this._fillStyle = v;
      },
      get fillStyle() {
        return this._fillStyle;
      },
      set strokeStyle(v) {
        this._strokeStyle = v;
      },
      get strokeStyle() {
        return this._strokeStyle;
      },
      set lineWidth(v) {
        lineWidths.push(v);
        this._lineWidth = v;
      },
      get lineWidth() {
        return this._lineWidth;
      },
      set font(v) {
        fonts.push(v);
        this._font = v;
      },
      get font() {
        return this._font;
      },
      textBaseline: '',
      textAlign: '',
      save: () => calls.push(['save']),
      restore: () => calls.push(['restore']),
      fillRect: (...a) => calls.push(['fillRect', ...a]),
      setLineDash: (a) => {
        dashes.push(a);
        calls.push(['setLineDash', a]);
      },
      beginPath: () => calls.push(['beginPath']),
      moveTo: (...a) => calls.push(['moveTo', ...a]),
      lineTo: (...a) => calls.push(['lineTo', ...a]),
      stroke: () => calls.push(['stroke']),
      arc: (...a) => calls.push(['arc', ...a]),
      fill: () => calls.push(['fill']),
      fillText: (...a) => calls.push(['fillText', ...a]),
    };
    return ctx;
  }

  function makeRenderer(width = 800, height = 600) {
    const ctx = makeMockCtx();
    const canvas = {
      width,
      height,
      getContext: (type) => (type === '2d' ? ctx : null),
    };
    const renderer = new Renderer(canvas);
    return { renderer, ctx, canvas };
  }

  function names(ctx) {
    return ctx.calls.map((c) => c[0]);
  }

  it('clearCanvas fills the full canvas in black (Req 1.3)', () => {
    const { renderer, ctx, canvas } = makeRenderer();
    renderer.clearCanvas();
    expect(ctx.fillStyles).toContain('#000');
    const fillRect = ctx.calls.find((c) => c[0] === 'fillRect');
    expect(fillRect).toEqual(['fillRect', 0, 0, canvas.width, canvas.height]);
  });

  it('drawCenterLine draws a dashed vertical line with lineWidth 2 and resets the dash (Req 1.3)', () => {
    const { renderer, ctx, canvas } = makeRenderer();
    renderer.drawCenterLine();
    // Dash set to [10,10] then reset to [].
    expect(ctx.dashes[0]).toEqual([10, 10]);
    expect(ctx.dashes[ctx.dashes.length - 1]).toEqual([]);
    expect(ctx.lineWidths).toContain(2);
    const moveTo = ctx.calls.find((c) => c[0] === 'moveTo');
    const lineTo = ctx.calls.find((c) => c[0] === 'lineTo');
    expect(moveTo).toEqual(['moveTo', canvas.width / 2, 0]);
    expect(lineTo).toEqual(['lineTo', canvas.width / 2, canvas.height]);
    expect(names(ctx)).toContain('stroke');
  });

  it('drawPaddle draws a white filled rect at the paddle position (Req 9.2)', () => {
    const { renderer, ctx, canvas } = makeRenderer();
    const state = createInitialGameState();
    renderer.drawPaddle(state.leftPaddle);
    const expectedW = Math.max(10, canvas.width * PADDLE_WIDTH_NORM);
    const expectedH = Math.max(60, canvas.height * PADDLE_HEIGHT_NORM);
    const fillRect = ctx.calls.find((c) => c[0] === 'fillRect');
    expect(fillRect).toEqual([
      'fillRect',
      state.leftPaddle.x * canvas.width,
      state.leftPaddle.y * canvas.height,
      expectedW,
      expectedH,
    ]);
    expect(ctx.fillStyles).toContain('#fff');
  });

  it('drawBall draws a white arc + fill during PLAYING (Req 9.1)', () => {
    const { renderer, ctx, canvas } = makeRenderer();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    renderer.drawBall(state);
    const arc = ctx.calls.find((c) => c[0] === 'arc');
    const expectedR = Math.max(8, canvas.width * BALL_RADIUS_NORM);
    expect(arc).toEqual([
      'arc',
      state.ball.position.x * canvas.width,
      state.ball.position.y * canvas.height,
      expectedR,
      0,
      Math.PI * 2,
    ]);
    expect(names(ctx)).toContain('fill');
  });

  it('drawBall is skipped on the MODE_SELECTION start screen', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState(); // phase MODE_SELECTION
    renderer.drawBall(state);
    expect(names(ctx)).not.toContain('arc');
  });

  it('drawScoreboard renders both scores with a height-relative monospace font (Req 6.1)', () => {
    const { renderer, ctx, canvas } = makeRenderer();
    const state = createInitialGameState();
    state.scoreLeft = 3;
    state.scoreRight = 5;
    renderer.drawScoreboard(state);
    const texts = ctx.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]);
    expect(texts).toContain('3');
    expect(texts).toContain('5');
    const fontPx = Math.floor(canvas.height * 0.1);
    expect(ctx.fonts).toContain(`${fontPx}px monospace`);
  });

  it('draw() invokes the full static pipeline in order', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    renderer.draw(state);
    const seq = names(ctx);
    // Background fill happens first; a paddle and ball are both drawn.
    expect(seq[0]).toBe('fillRect'); // clearCanvas background
    expect(seq.filter((n) => n === 'fillRect').length).toBeGreaterThanOrEqual(3); // bg + 2 paddles
    expect(seq).toContain('arc'); // ball
    expect(seq).toContain('fillText'); // scoreboard
  });

  it('draw() remains a no-op when ctx is null', () => {
    const renderer = new Renderer(null);
    expect(() => renderer.draw(createInitialGameState())).not.toThrow();
  });
});

describe('debounce', () => {
  it('invokes the wrapped function only once after rapid calls', () => {
    let calls = 0;
    const fn = debounce(() => {
      calls += 1;
    }, 0);
    fn();
    fn();
    fn();
    return new Promise((resolve) => {
      setTimeout(() => {
        expect(calls).toBe(1);
        resolve();
      }, 5);
    });
  });
});

describe('Renderer.drawOverlay (non-playing phases)', () => {
  // Local mock 2D context mirroring the static-elements pattern: records every
  // fillText call and its arguments.
  function makeMockCtx() {
    const calls = [];
    const fillStyles = [];
    const fonts = [];
    const ctx = {
      calls,
      fillStyles,
      fonts,
      set fillStyle(v) {
        fillStyles.push(v);
        this._fillStyle = v;
      },
      get fillStyle() {
        return this._fillStyle;
      },
      set font(v) {
        fonts.push(v);
        this._font = v;
      },
      get font() {
        return this._font;
      },
      textBaseline: '',
      textAlign: '',
      save: () => calls.push(['save']),
      restore: () => calls.push(['restore']),
      fillRect: (...a) => calls.push(['fillRect', ...a]),
      fillText: (...a) => calls.push(['fillText', ...a]),
    };
    return ctx;
  }

  function makeRenderer(width = 800, height = 600) {
    const ctx = makeMockCtx();
    const canvas = {
      width,
      height,
      getContext: (type) => (type === '2d' ? ctx : null),
    };
    const renderer = new Renderer(canvas);
    return { renderer, ctx, canvas };
  }

  function texts(ctx) {
    return ctx.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]);
  }

  it('MODE_SELECTION draws the title and both mode options (Req 2.1)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState(); // phase MODE_SELECTION
    renderer.drawOverlay(state);
    const t = texts(ctx);
    expect(t).toContain('PADDLE GAME');
    expect(t).toContain('1 — Single Player');
    expect(t).toContain('2 — Two Player');
  });

  it('MODE_SELECTION with inputError draws the error string (Req 2.5)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    state.inputError = 'No keyboard detected';
    renderer.drawOverlay(state);
    expect(texts(ctx)).toContain('No keyboard detected');
  });

  it('MODE_SELECTION without inputError draws no error text', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    renderer.drawOverlay(state);
    // Only the title + two options; nothing extra for the error slot.
    expect(texts(ctx)).toEqual([
      'PADDLE GAME',
      '1 — Single Player',
      '2 — Two Player',
    ]);
  });

  it('PAUSED draws the PAUSED label (Req 8.4)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    state.phase = 'PAUSED';
    renderer.drawOverlay(state);
    expect(texts(ctx)).toContain('PAUSED');
  });

  it('GAME_OVER draws winner, final score, and a Play Again prompt (Req 7.2, 7.3)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    state.phase = 'GAME_OVER';
    state.winner = 'LEFT';
    state.scoreLeft = 7;
    state.scoreRight = 4;
    renderer.drawOverlay(state);
    const t = texts(ctx);
    expect(t).toContain('Left Player Wins!');
    expect(t).toContain('7 - 4');
    expect(t.some((s) => /play again/i.test(s))).toBe(true);
  });

  it('GAME_OVER names the right player as winner when state.winner is RIGHT (Req 7.2)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    state.phase = 'GAME_OVER';
    state.winner = 'RIGHT';
    state.scoreLeft = 5;
    state.scoreRight = 7;
    renderer.drawOverlay(state);
    expect(texts(ctx)).toContain('Right Player Wins!');
  });

  it('is a no-op during PLAYING (no fillText calls)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    state.phase = 'PLAYING';
    renderer.drawOverlay(state);
    expect(ctx.calls.filter((c) => c[0] === 'fillText')).toHaveLength(0);
  });

  it('is a no-op during SCORE_PAUSE (no fillText calls)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState();
    state.phase = 'SCORE_PAUSE';
    renderer.drawOverlay(state);
    expect(ctx.calls.filter((c) => c[0] === 'fillText')).toHaveLength(0);
  });

  it('remains a no-op when ctx is null', () => {
    const renderer = new Renderer(null);
    const state = createInitialGameState();
    state.phase = 'GAME_OVER';
    expect(() => renderer.drawOverlay(state)).not.toThrow();
  });
});

describe('Renderer.drawFlash (scoring flash animation)', () => {
  // Mock 2D context recording fillRect calls and fillStyle assignments.
  function makeMockCtx() {
    const calls = [];
    const fillStyles = [];
    const ctx = {
      calls,
      fillStyles,
      set fillStyle(v) {
        fillStyles.push(v);
        this._fillStyle = v;
      },
      get fillStyle() {
        return this._fillStyle;
      },
      save: () => calls.push(['save']),
      restore: () => calls.push(['restore']),
      fillRect: (...a) => calls.push(['fillRect', ...a]),
    };
    return ctx;
  }

  function makeRenderer(width = 800, height = 600) {
    const ctx = makeMockCtx();
    const canvas = {
      width,
      height,
      getContext: (type) => (type === '2d' ? ctx : null),
    };
    const renderer = new Renderer(canvas);
    return { renderer, ctx, canvas };
  }

  function rects(ctx) {
    return ctx.calls.filter((c) => c[0] === 'fillRect');
  }

  // Parses the alpha out of an "rgba(255, 255, 255, A)" fill string.
  function alphaOf(fillStyle) {
    const m = /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/.exec(fillStyle);
    return m ? Number(m[1]) : null;
  }

  function activeFlash(side, elapsed = 0, duration = FLASH_DURATION) {
    const state = createInitialGameState();
    state.phase = 'SCORE_PAUSE';
    state.flash = { active: true, side, elapsed, duration };
    return state;
  }

  it('draws nothing when the flash is inactive (Req 9.4)', () => {
    const { renderer, ctx } = makeRenderer();
    const state = createInitialGameState(); // flash.active === false
    renderer.drawFlash(state);
    expect(rects(ctx)).toHaveLength(0);
  });

  it('fills the LEFT half when the left side conceded (Req 9.4)', () => {
    const { renderer, ctx, canvas } = makeRenderer();
    renderer.drawFlash(activeFlash('LEFT', 0));
    const rect = rects(ctx)[0];
    expect(rect).toEqual(['fillRect', 0, 0, canvas.width / 2, canvas.height]);
  });

  it('fills the RIGHT half when the right side conceded (Req 9.4)', () => {
    const { renderer, ctx, canvas } = makeRenderer();
    renderer.drawFlash(activeFlash('RIGHT', 0));
    const rect = rects(ctx)[0];
    expect(rect).toEqual([
      'fillRect',
      canvas.width / 2,
      0,
      canvas.width / 2,
      canvas.height,
    ]);
  });

  it('starts at alpha 0.5 and fades as elapsed increases (Req 9.4)', () => {
    const { renderer: r0, ctx: c0 } = makeRenderer();
    r0.drawFlash(activeFlash('LEFT', 0, FLASH_DURATION));
    const alphaStart = alphaOf(c0.fillStyles[c0.fillStyles.length - 1]);
    expect(alphaStart).toBeCloseTo(0.5, 10);

    const { renderer: r1, ctx: c1 } = makeRenderer();
    r1.drawFlash(activeFlash('LEFT', FLASH_DURATION / 2, FLASH_DURATION));
    const alphaMid = alphaOf(c1.fillStyles[c1.fillStyles.length - 1]);
    expect(alphaMid).toBeCloseTo(0.25, 10);

    // Alpha decreases monotonically as elapsed grows.
    expect(alphaMid).toBeLessThan(alphaStart);
  });

  it('draws nothing once the flash has finished (elapsed >= duration) (Req 9.4)', () => {
    const { renderer, ctx } = makeRenderer();
    renderer.drawFlash(activeFlash('RIGHT', FLASH_DURATION, FLASH_DURATION));
    expect(rects(ctx)).toHaveLength(0);
  });

  it('remains a no-op when ctx is null', () => {
    const renderer = new Renderer(null);
    const state = activeFlash('LEFT', 0);
    expect(() => renderer.drawFlash(state)).not.toThrow();
  });
});

// --- Game Loop: stepGame / createGameLoop (task 10.1, Req 1.3, 2.4) ---

function realDeps() {
  return {
    input: new InputHandler(),
    physics: new PhysicsEngine(),
    ai: new AIController(() => 0.5),
    stateMachine: new StateMachine({ rng: () => 0.5 }),
  };
}

describe('stepGame', () => {
  it('advances the ball by velocity * dt while PLAYING', () => {
    const state = playingState('TWO_PLAYER');
    state.ball.position = { x: 0.5, y: 0.5 };
    state.ball.velocity = { x: 0.2, y: 0.1 }; // normalized per second
    const dt = 100; // ms → 0.1 s

    const startX = state.ball.position.x;
    const startY = state.ball.position.y;
    stepGame(state, dt, realDeps());

    expect(state.ball.position.x).toBeCloseTo(startX + 0.2 * (dt / 1000), 10);
    expect(state.ball.position.y).toBeCloseTo(startY + 0.1 * (dt / 1000), 10);
  });

  it('does not move the ball when not PLAYING', () => {
    const state = createInitialGameState(); // MODE_SELECTION
    state.ball.position = { x: 0.5, y: 0.5 };
    state.ball.velocity = { x: 0.2, y: 0.1 };
    stepGame(state, 100, realDeps());
    expect(state.ball.position).toEqual({ x: 0.5, y: 0.5 });
  });

  it('accumulates scorePauseElapsed and resumes PLAYING at the threshold', () => {
    const state = playingState('TWO_PLAYER');
    state.phase = 'SCORE_PAUSE';
    state.scorePauseElapsed = 0;
    state.lastConcededSide = 'LEFT';
    const deps = realDeps();

    // Not yet at threshold → stays paused, elapsed accumulates.
    stepGame(state, SCORE_PAUSE_DURATION - 100, deps);
    expect(state.phase).toBe('SCORE_PAUSE');
    expect(state.scorePauseElapsed).toBe(SCORE_PAUSE_DURATION - 100);

    // Crossing the threshold → SCORE_TIMER_EXPIRED resumes play.
    stepGame(state, 100, deps);
    expect(state.phase).toBe('PLAYING');
  });

  it('triggers SCORE_TIMER_EXPIRED via the state machine at threshold', () => {
    const state = playingState('TWO_PLAYER');
    state.phase = 'SCORE_PAUSE';
    state.scorePauseElapsed = 0;
    const events = [];
    const spyStateMachine = {
      transition: (s, event) => {
        events.push(event);
        s.phase = 'PLAYING';
      },
      checkWinCondition: () => {},
    };
    const deps = { ...realDeps(), stateMachine: spyStateMachine };

    stepGame(state, SCORE_PAUSE_DURATION, deps);
    expect(events).toEqual(['SCORE_TIMER_EXPIRED']);
  });

  it('does not relaunch during SCORE_PAUSE if the match is already won', () => {
    const state = playingState('TWO_PLAYER');
    state.phase = 'SCORE_PAUSE';
    state.scorePauseElapsed = 0;
    state.scoreLeft = WIN_SCORE;
    const events = [];
    const spyStateMachine = {
      transition: (s, event) => events.push(event),
      checkWinCondition: () => {},
    };
    const deps = { ...realDeps(), stateMachine: spyStateMachine };

    stepGame(state, SCORE_PAUSE_DURATION, deps);
    expect(events).toEqual([]);
    expect(state.phase).toBe('SCORE_PAUSE');
  });

  it('advances and deactivates the flash after its duration elapses', () => {
    const state = playingState('TWO_PLAYER');
    state.flash = { active: true, side: 'LEFT', elapsed: 0, duration: FLASH_DURATION };

    stepGame(state, FLASH_DURATION - 1, realDeps());
    expect(state.flash.active).toBe(true);
    expect(state.flash.elapsed).toBe(FLASH_DURATION - 1);

    stepGame(state, 1, realDeps());
    expect(state.flash.active).toBe(false);
  });

  it('advances the flash even when not PLAYING', () => {
    const state = createInitialGameState(); // MODE_SELECTION
    state.flash = { active: true, side: 'RIGHT', elapsed: 0, duration: FLASH_DURATION };
    stepGame(state, FLASH_DURATION, realDeps());
    expect(state.flash.active).toBe(false);
  });
});

describe('createGameLoop', () => {
  it('draws each frame and steps the game via tick', () => {
    const state = playingState('TWO_PLAYER');
    state.ball.position = { x: 0.5, y: 0.5 };
    state.ball.velocity = { x: 0.1, y: 0 };
    let drawCount = 0;
    let lastDrawnState = null;
    const renderer = {
      draw: (s) => {
        drawCount += 1;
        lastDrawnState = s;
      },
    };
    const loop = createGameLoop(state, realDeps(), renderer, {
      requestFrame: () => 0, // never auto-advance
    });

    loop.tick(0); // first frame, dt = 0
    expect(drawCount).toBe(1);
    expect(lastDrawnState).toBe(state);
    expect(state.ball.position.x).toBe(0.5); // dt=0 → no movement

    loop.tick(40); // dt = 40ms (within FRAME_CAP_MS)
    expect(drawCount).toBe(2);
    expect(state.ball.position.x).toBeCloseTo(0.5 + 0.1 * (40 / 1000), 10);
  });

  it('caps dt at FRAME_CAP_MS for large timestamp gaps', () => {
    const state = playingState('TWO_PLAYER');
    state.ball.position = { x: 0.5, y: 0.5 };
    state.ball.velocity = { x: 1, y: 0 }; // 1 canvas-width / s
    const renderer = { draw: () => {} };
    const loop = createGameLoop(state, realDeps(), renderer, {
      requestFrame: () => 0,
    });

    loop.tick(0); // establish baseline, dt = 0
    loop.tick(100000); // huge gap → should cap at FRAME_CAP_MS

    const expectedDx = 1 * (FRAME_CAP_MS / 1000);
    expect(state.ball.position.x).toBeCloseTo(0.5 + expectedDx, 10);
  });

  it('start schedules a frame and stop cancels it', () => {
    const state = playingState('TWO_PLAYER');
    const renderer = { draw: () => {} };
    let scheduled = 0;
    const loop = createGameLoop(state, realDeps(), renderer, {
      requestFrame: () => {
        scheduled += 1;
        return 42; // a handle; do not re-invoke to avoid infinite recursion
      },
    });

    loop.start();
    expect(scheduled).toBe(1); // one frame scheduled
    loop.stop(); // should not throw
  });
});

// -----------------------------------------------------------------------------
// initGame — DOM wiring (task 10.2)
// -----------------------------------------------------------------------------

// Builds a minimal truthy mock 2D context implementing the no-op drawing
// methods Renderer.draw relies on, plus settable style properties. This lets
// initGame wire up and start the loop (Renderer.draw runs without throwing).
function makeMockCtx() {
  return {
    // settable style/state properties
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: '',
    textBaseline: '',
    // no-op drawing methods
    save() {},
    restore() {},
    fillRect() {},
    setLineDash() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    arc() {},
    fill() {},
    fillText() {},
  };
}

// Builds a fake canvas whose 2D context is a truthy mock, so Renderer.draw runs
// (as no-ops) and the game wires up and starts as in a real browser.
function makeFakeCanvas() {
  const ctx = makeMockCtx();
  return {
    width: 0,
    height: 0,
    getContext: (type) => (type === '2d' ? ctx : null),
  };
}

// Builds a fake canvas whose 2D context is null (getContext('2d') returns null),
// used to exercise the missing-context error path in initGame.
function makeNullCtxCanvas() {
  return {
    width: 0,
    height: 0,
    getContext: () => null,
  };
}

// A fake document that returns the fake canvas for id 'game' (or whatever id is
// provided via the map), records any addEventListener registrations, and
// supports createElement/body so the missing-context error path can append a
// message element without throwing.
function makeFakeDoc({ canvas } = {}) {
  const elements = { game: canvas === undefined ? makeFakeCanvas() : canvas };
  const listeners = new Map();
  const body = { children: [], appendChild(el) { this.children.push(el); } };
  return {
    elements,
    listeners,
    body,
    readyState: 'complete',
    getElementById: (id) => elements[id] ?? null,
    createElement: (tag) => ({ tagName: tag, textContent: '' }),
    addEventListener: (type, handler) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
  };
}

// A fake window that records addEventListener registrations and can dispatch
// synthetic events to them.
function makeFakeWin() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener: (type, handler) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    dispatch(type, event) {
      const handlers = listeners.get(type) || [];
      for (const h of handlers) h(event);
    },
  };
}

// Sends a synthetic keydown with the given key (and optional preventDefault spy).
function keydown(win, key, extra = {}) {
  win.dispatch('keydown', { key, ...extra });
}

function keyup(win, key) {
  win.dispatch('keyup', { key });
}

describe('initGame — DOM wiring', () => {
  it('returns early and does not throw when the canvas is missing', () => {
    const doc = makeFakeDoc({ canvas: null });
    const win = makeFakeWin();
    let result;
    expect(() => {
      result = initGame(doc, win);
    }).not.toThrow();
    expect(result).toBeUndefined();
    // No listeners should have been wired.
    expect(win.listeners.size).toBe(0);
  });

  it('shows an error in the page body and does not start when the 2D context is unavailable', () => {
    const doc = makeFakeDoc({ canvas: makeNullCtxCanvas() });
    const win = makeFakeWin();
    let result;
    expect(() => {
      result = initGame(doc, win);
    }).not.toThrow();

    // No game started — early return with no value.
    expect(result).toBeUndefined();
    // No gameplay listeners wired (loop never started).
    expect(win.listeners.has('keydown')).toBe(false);
    expect(win.listeners.size).toBe(0);
    // An error message element was appended to the body.
    expect(doc.body.children.length).toBe(1);
    expect(doc.body.children[0].textContent).toMatch(/canvas 2D context/i);
  });

  it("keydown '1' in MODE_SELECTION sets SINGLE_PLAYER and transitions to PLAYING", () => {
    const doc = makeFakeDoc();
    const win = makeFakeWin();
    const game = initGame(doc, win);
    game.loop.stop(); // cancel any pending frame

    expect(game.state.phase).toBe('MODE_SELECTION');
    keydown(win, '1');
    expect(game.state.mode).toBe('SINGLE_PLAYER');
    expect(game.state.phase).toBe('PLAYING');
  });

  it("keydown '2' in MODE_SELECTION sets TWO_PLAYER and transitions to PLAYING", () => {
    const doc = makeFakeDoc();
    const win = makeFakeWin();
    const game = initGame(doc, win);
    game.loop.stop();

    keydown(win, '2');
    expect(game.state.mode).toBe('TWO_PLAYER');
    expect(game.state.phase).toBe('PLAYING');
  });

  it('Escape during PLAYING transitions to PAUSED', () => {
    const doc = makeFakeDoc();
    const win = makeFakeWin();
    const game = initGame(doc, win);
    game.loop.stop();

    keydown(win, '2'); // enter PLAYING
    expect(game.state.phase).toBe('PLAYING');
    keydown(win, 'Escape');
    expect(game.state.phase).toBe('PAUSED');
  });

  it('Space during GAME_OVER transitions back to MODE_SELECTION (PLAY_AGAIN)', () => {
    const doc = makeFakeDoc();
    const win = makeFakeWin();
    const game = initGame(doc, win);
    game.loop.stop();

    // Drive to GAME_OVER directly via the state machine.
    keydown(win, '2'); // PLAYING
    game.state.scoreLeft = WIN_SCORE;
    game.stateMachine.transition(game.state, 'SCORE_REACHED_7');
    expect(game.state.phase).toBe('GAME_OVER');

    keydown(win, ' ');
    expect(game.state.phase).toBe('MODE_SELECTION');
  });

  it('a movement key during PLAYING is forwarded to input.onKeyDown', () => {
    const doc = makeFakeDoc();
    const win = makeFakeWin();
    const game = initGame(doc, win);
    game.loop.stop();

    keydown(win, '2'); // PLAYING
    keydown(win, 'w');
    expect(game.input.keys.get('w')).toBe(true);
  });

  it('keyup clears the key in the input map', () => {
    const doc = makeFakeDoc();
    const win = makeFakeWin();
    const game = initGame(doc, win);
    game.loop.stop();

    keydown(win, '2'); // PLAYING
    keydown(win, 'w');
    expect(game.input.keys.get('w')).toBe(true);
    keyup(win, 'w');
    expect(game.input.keys.get('w')).toBe(false);
  });

  it('calls preventDefault for ArrowUp/ArrowDown/Space when available', () => {
    const doc = makeFakeDoc();
    const win = makeFakeWin();
    const game = initGame(doc, win);
    game.loop.stop();

    keydown(win, '2'); // PLAYING
    let prevented = 0;
    keydown(win, 'ArrowUp', { preventDefault: () => (prevented += 1) });
    keydown(win, 'ArrowDown', { preventDefault: () => (prevented += 1) });
    expect(prevented).toBe(2);
  });
});
