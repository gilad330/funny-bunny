# funny-bunny — Game Spec (MVP)

A 2-player web air-hockey / Pong hybrid. Each player on their own device, connected over the internet.

## Stack

- **Server:** Node.js + Express + Socket.IO (server-authoritative)
- **Client:** Plain HTML + JS + HTML5 Canvas (no framework)

## Court & geometry

- The browser viewport is the court. Phone clients are **locked to landscape**.
- Origin: top-left `(0,0)`; +x right, +y down. Width `W`, height `H`.
- **Paddles:** filled circles, diameter = `0.20 * H`.
  - Left paddle center sits at `x = 0.05 * W` (inset — leaves a "goal zone" between paddle and wall).
  - Right paddle center sits at `x = 0.95 * W`.
  - Paddles move on the y-axis only. Clamped to `[radius, H - radius]`.
- **Ball:** filled circle, diameter ≈ `0.04 * H` (tunable).
- **Walls:** top (`y=0`) and bottom (`y=H`) bounce the ball. Left (`x=0`) and right (`x=W`) are goal lines.

## Ball physics

- **Initial speed:** `S` (tunable constant). At kickoff, velocity is purely horizontal: `(±S, 0)`.
- **Kickoff direction:**
  - First kickoff of the match: toward the **left** player (`-x`).
  - Subsequent kickoffs (after a goal): toward the player who just **conceded**.
- **Wall bounce (top/bottom):** vertical velocity component is negated. **Speed unchanged.**
- **Paddle bounce (circle ↔ circle):** elastic reflection along the *contact normal* (the line from paddle-center to ball-center at the moment of contact). After the bounce, the **speed magnitude is multiplied by 1.05**. This naturally gives "aim by paddle position" — hits near the edge of the paddle deflect at sharper angles.
- **Goal:** ball center crosses `x = 0` (right player scores) or `x = W` (left player scores).

## Controls

- **Desktop keyboard:** `p` = up, `l` = down. Smooth motion: while a key is held, the paddle moves at a constant velocity. Both keys released = paddle stops (no inertia).
- **Phone touch:** drag-relative — when the finger moves Δy, the paddle moves by the same Δy (clamped to the court). Lifting the finger leaves the paddle where it is.
- Each client controls **only its own paddle**.

## Multiplayer flow

- **Room model:** the server supports multiple concurrent rooms.
- **Host creates a game:** server generates a unique room ID and returns a shareable URL like `https://<host>/?room=<id>`.
- **Guest joins:** opens the URL, joins the same room as the second player.
- The first connection to a room becomes the **left** player; the second becomes **right**.
- A room is full at 2 players. Additional connections to a full room are rejected (MVP — no spectators).

### Server authority

- The server runs the physics simulation tick (e.g. 60 Hz).
- Clients send only **input intent** (current paddle target / key state) to the server.
- The server broadcasts authoritative state (paddle positions, ball position+velocity, scores, phase) to both clients each tick.
- Clients render received state on canvas. **No client-side physics** in the MVP.

## Match flow

1. **Waiting room:** first player connects, sees "waiting for opponent." Second player connects → match begins.
2. **Pre-game countdown:** 3 → 2 → 1 → GO, then ball is released.
3. **Rally:** ball moves, players move paddles, physics runs.
4. **Goal scored:** scorer's score increments; **brief pause (~1.5s)** with ball frozen at center; then kickoff toward the conceder.
5. **Match end:** first player to **5 goals** wins. Show "Player X wins" with a **Play Again** button. Both players must click Play Again to restart; otherwise the room stays in end-state.
6. **Disconnect:** if a player drops mid-match, the game **pauses** and the remaining player sees "Opponent disconnected — waiting." If they reconnect (same room), the match resumes. (Reconnection identification mechanism: TBD during implementation.)

## Out of scope for MVP

- Spectators
- Sound effects / music
- Animations beyond the minimum (no particle effects, no screen shake)
- Accounts, login, persistent stats
- Matchmaking / public lobby (rooms are share-by-URL only)
- Mobile portrait mode
- Multiple ball variants, power-ups, obstacles

## Tunable constants (initial guesses, easy to adjust)

| Constant | Initial value | Notes |
|---|---|---|
| Server tick rate | 60 Hz | |
| Ball initial speed `S` | 0.4 × W per second | scales with court width |
| Paddle move speed | 0.7 × H per second | desktop key-held |
| Speed-up factor on paddle hit | × 1.05 | per spec |
| Goal pause | 1500 ms | between goal and next kickoff |
| Win score | 5 | per spec |
