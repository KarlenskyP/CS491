# Requirements Document

## Introduction

A classic Pong-style paddle game implemented in HTML5 and JavaScript. The game renders on an HTML5 canvas and supports two modes: two-player local play (both players using the same keyboard) and single-player play against an AI opponent. A ball bounces between paddles and the walls; players score points when the opponent misses the ball. The game tracks scores and announces a winner when a target score is reached.

## Glossary

- **Game**: The overall paddle game application running in the browser.
- **Canvas**: The HTML5 `<canvas>` element used as the rendering surface.
- **Ball**: The circular object that bounces between paddles and walls.
- **Paddle**: A rectangular player-controlled or AI-controlled element used to deflect the Ball.
- **Player_One**: The human player controlling the left Paddle via keyboard.
- **Player_Two**: The human player controlling the right Paddle via keyboard in two-player mode.
- **AI_Controller**: The computer-controlled opponent that moves the right Paddle in single-player mode.
- **Score**: The integer count of points accumulated by a player during a match.
- **Match**: A single game session from start to finish, ending when a player reaches the winning score.
- **Scoreboard**: The UI area that displays the current Score for both sides.
- **Game_Loop**: The repeating update-and-render cycle driven by `requestAnimationFrame`.
- **Collision**: A detected overlap between the Ball and a Paddle or a wall boundary.
- **Input_Handler**: The component that reads and stores keyboard state.
- **Renderer**: The component responsible for drawing all game elements onto the Canvas.
- **Physics_Engine**: The component that updates Ball position and velocity each frame.
- **Game_State**: The current status of the Game (e.g., `idle`, `playing`, `paused`, `game_over`).

---

## Requirements

### Requirement 1: Canvas and Responsive Layout

**User Story:** As a player, I want the game canvas to fit my browser window, so that I can play comfortably on different screen sizes.

#### Acceptance Criteria

1. THE Game SHALL render all game elements on a single HTML5 Canvas element.
2. WHEN the browser window is resized, THE Canvas SHALL scale to fit within the viewport while maintaining a 4:3 aspect ratio, with the Canvas width not exceeding the viewport width and the Canvas height not exceeding the viewport height.
3. WHILE the Game_State is `playing`, THE Renderer SHALL redraw all game elements on every Game_Loop tick, completing each redraw within 16 milliseconds.
4. THE Canvas SHALL have a minimum width of 480 pixels and a minimum height of 360 pixels.
5. IF the viewport width or height is too small to accommodate the minimum Canvas dimensions of 480×360 pixels, THEN THE Canvas SHALL render at its minimum dimensions without scaling down further.

---

### Requirement 2: Game Mode Selection

**User Story:** As a player, I want to choose between single-player and two-player modes, so that I can play alone against the AI or with a friend.

#### Acceptance Criteria

1. WHEN the Game first loads, THE Game SHALL display a start screen with exactly two selectable options: single-player mode and two-player mode.
2. WHEN the player selects single-player mode, THE Game SHALL assign Player_One to the left Paddle and AI_Controller to the right Paddle.
3. WHEN the player selects two-player mode, THE Game SHALL assign Player_One to the left Paddle and Player_Two to the right Paddle.
4. WHILE the start screen is displayed, THE Game SHALL not begin the Game_Loop until a mode is selected.
5. IF the Game loads and no input device capable of providing player input is detected, THEN THE Game SHALL display an error message indicating that a required input device is unavailable and keep the start screen visible.

---

### Requirement 3: Paddle Controls

**User Story:** As a player, I want to control my paddle with the keyboard, so that I can deflect the ball and score points.

#### Acceptance Criteria

1. WHILE the `W` key is held down and the Game_State is `playing`, THE Input_Handler SHALL move Player_One's Paddle upward at a rate of 400 pixels per second scaled to Canvas height.
2. WHILE the `S` key is held down and the Game_State is `playing`, THE Input_Handler SHALL move Player_One's Paddle downward at a rate of 400 pixels per second scaled to Canvas height.
3. WHILE the `ArrowUp` key is held down, the Game_State is `playing`, and the active mode is two-player, THE Input_Handler SHALL move Player_Two's Paddle upward at a rate of 400 pixels per second scaled to Canvas height.
4. WHILE the `ArrowDown` key is held down, the Game_State is `playing`, and the active mode is two-player, THE Input_Handler SHALL move Player_Two's Paddle downward at a rate of 400 pixels per second scaled to Canvas height.
5. IF a Paddle's top edge reaches the top boundary of the Canvas and the corresponding movement key commands upward movement, THEN THE Physics_Engine SHALL prevent further upward movement of that Paddle.
6. IF a Paddle's bottom edge reaches the bottom boundary of the Canvas and the corresponding movement key commands downward movement, THEN THE Physics_Engine SHALL prevent further downward movement of that Paddle.
7. WHEN a movement key is released, THE Input_Handler SHALL stop the corresponding Paddle movement within one rendered frame.
8. WHILE the `W` key and `S` key are both held simultaneously, THE Input_Handler SHALL apply no net vertical movement to Player_One's Paddle.
9. WHILE the `ArrowUp` key and `ArrowDown` key are both held simultaneously in two-player mode, THE Input_Handler SHALL apply no net vertical movement to Player_Two's Paddle.

---

### Requirement 4: AI Opponent

**User Story:** As a single-player, I want the AI to control the right paddle, so that I have a challenging opponent to play against.

#### Acceptance Criteria

1. WHILE the Game_State is `playing` in single-player mode, THE AI_Controller SHALL update the right Paddle position on every Game_Loop tick.
2. WHEN the Ball is moving toward the right Paddle, THE AI_Controller SHALL move the right Paddle toward the Ball's vertical center at a rate not exceeding 350 pixels per second scaled to Canvas height.
3. WHEN the Ball is moving away from the right Paddle, THE AI_Controller SHALL keep the right Paddle stationary.
4. THE AI_Controller SHALL introduce a positional error by targeting a Y position offset from the Ball's vertical center by a random value in the range of −15% to +15% of Paddle height, recalculated each time the Ball's direction toward the right Paddle changes from away to toward.
5. IF the Game_State transitions out of `playing` in single-player mode, THEN THE AI_Controller SHALL cease all right Paddle position updates until the Game_State returns to `playing`.
6. IF the calculated target Y position for the right Paddle would place any part of the Paddle outside the Canvas boundary, THEN THE AI_Controller SHALL clamp the target Y position so that the Paddle remains fully within the Canvas.

---

### Requirement 5: Ball Physics and Movement

**User Story:** As a player, I want the ball to bounce realistically off paddles and walls, so that the gameplay feels fair and predictable.

#### Acceptance Criteria

1. WHEN the Match starts, THE Physics_Engine SHALL launch the Ball from the center of the Canvas at an initial speed of 300 pixels per second scaled to Canvas width, directed randomly toward the left or right player with equal probability, at a randomised angle between -45° and 45° of horizontal.
2. WHEN the Ball reaches the top or bottom boundary of the Canvas, THE Physics_Engine SHALL reflect the Ball's vertical velocity component.
3. WHEN the Ball makes contact with a Paddle's surface, THE Physics_Engine SHALL reflect the Ball's horizontal velocity component.
4. WHEN the Ball makes contact with a Paddle's surface, THE Physics_Engine SHALL adjust the Ball's vertical velocity component based on the normalized offset between the Ball center and the Paddle center, mapping zero offset to 0° and maximum offset (half Paddle height) to ±60°, clamped within ±60° of horizontal.
5. IF the Ball's speed after a Paddle Collision is less than 600 pixels per second scaled to Canvas width, THEN THE Physics_Engine SHALL increase the Ball's speed by 5% after that Paddle Collision, capped at 600 pixels per second scaled to Canvas width.
6. IF the Ball exits the Canvas through the left or right boundary, THEN THE Physics_Engine SHALL freeze the Ball at its exit position and signal a scoring event.

---

### Requirement 6: Score Tracking

**User Story:** As a player, I want to see the current score during the game, so that I know who is winning.

#### Acceptance Criteria

1. THE Scoreboard SHALL display Player_One's Score and the opposing side's Score (Player_Two or AI_Controller) at all times while the Game_State is `playing`.
2. WHEN the Ball exits the Canvas through the right boundary, THE Game SHALL increment Player_One's Score by 1.
3. WHEN the Ball exits the Canvas through the left boundary, THE Game SHALL increment Player_Two's Score (or AI_Controller's Score in single-player mode) by 1.
4. WHEN a score event occurs, THE Game SHALL freeze the Ball at its exit position and halt normal Game_Loop updates for exactly 1 second.
5. WHEN the 1-second halt after a score event ends, THE Game SHALL reset the Ball to the center of the Canvas and relaunch it toward the side that just conceded.
6. THE Scoreboard SHALL update the displayed Score within the same Game_Loop tick as the scoring event.

---

### Requirement 7: Match End and Win Condition

**User Story:** As a player, I want the game to end and declare a winner when a score target is reached, so that matches have a clear conclusion.

#### Acceptance Criteria

1. WHEN a player's Score reaches 7 points, THE Game SHALL transition the Game_State to `game_over`.
2. WHEN the Game_State transitions to `game_over`, THE Game SHALL display the winning side's name and the final Score for both sides.
3. WHILE the Game_State is `game_over`, THE Game SHALL display a "Play Again" option.
4. WHEN "Play Again" is selected, THE Game SHALL reset both Scores to 0 and transition the Game_State to `mode_selection` to allow mode re-selection.

---

### Requirement 8: Pause and Resume

**User Story:** As a player, I want to pause and resume the game, so that I can take a break without losing my progress.

#### Acceptance Criteria

1. WHEN the `Escape` key is pressed and the Game_State is `playing`, THE Game SHALL transition the Game_State to `paused` and halt the Game_Loop.
2. WHEN the `Escape` key is pressed and the Game_State is `paused`, THE Game SHALL transition the Game_State to `playing` and resume the Game_Loop.
3. WHEN the `Escape` key is pressed and the Game_State is neither `playing` nor `paused`, THE Game SHALL make no Game_State transition.
4. WHILE the Game_State is `paused`, THE Renderer SHALL display a "Paused" overlay on the Canvas.
5. WHILE the Game_State is `paused`, THE Input_Handler SHALL ignore all Paddle movement inputs.

---

### Requirement 9: Visual Feedback

**User Story:** As a player, I want clear visual indicators for paddles, the ball, and scores, so that I can easily track game state at a glance.

#### Acceptance Criteria

1. THE Renderer SHALL draw the Ball as a filled circle with a radius equal to the greater of 8 pixels and 1.2% of Canvas width.
2. THE Renderer SHALL draw each Paddle as a filled rectangle with a height equal to the greater of 60 pixels and 15% of Canvas height, and a width equal to the greater of 10 pixels and 1.5% of Canvas width.
3. THE Renderer SHALL draw a dashed center line with a 2-pixel stroke width dividing the Canvas vertically to indicate the midfield boundary.
4. WHEN a scoring event occurs, THE Renderer SHALL display a flash animation on the half of the Canvas belonging to the side that conceded the point, lasting no more than 500 milliseconds.

---

### Requirement 10: Input Conflict Prevention

**User Story:** As a player, I want keyboard inputs from both players to be handled independently, so that simultaneous keypresses do not interfere with each other.

#### Acceptance Criteria

1. THE Input_Handler SHALL track the pressed state of the keys W, S, ArrowUp, and ArrowDown independently using a key-state map.
2. WHEN multiple keys from the set {W, S, ArrowUp, ArrowDown} are pressed simultaneously, THE Input_Handler SHALL process each key's effect without suppressing or overriding any other key's effect.
3. IF a keydown event is received for a key already marked as pressed in the key-state map, THEN THE Input_Handler SHALL ignore the duplicate event and retain the existing pressed state.
4. WHEN a keyup event is received for any of the keys W, S, ArrowUp, or ArrowDown, THE Input_Handler SHALL immediately mark that key as not pressed in the key-state map.
5. WHEN the Game_State transitions to `paused` or `game_over`, THE Input_Handler SHALL clear the pressed state of all keys in the key-state map.
