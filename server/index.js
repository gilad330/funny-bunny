import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientDir = join(__dirname, '..', 'client');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

app.use(express.static(clientDir));

const ASPECT = 16 / 9;
const TICK_HZ = 60;
const TICK_MS = 1000 / TICK_HZ;
const PADDLE_RADIUS = 0.10;
const PADDLE_MIN_Y = PADDLE_RADIUS;
const PADDLE_MAX_Y = 1 - PADDLE_RADIUS;
const PADDLE_SPEED = 0.7;
const PADDLE_X_LEFT = 0.05 * ASPECT;
const PADDLE_X_RIGHT = 0.95 * ASPECT;
const BALL_RADIUS = 0.02;
const INITIAL_SPEED = 0.4 * ASPECT;
const HIT_SPEEDUP = 1.05;
const PAUSE_MS = 1500;
const COUNTDOWN_MS = 3500;
const WIN_SCORE = 5;

const rooms = new Map();

function createInitialState() {
  return {
    paddles: { left: 0.5, right: 0.5 },
    ball: { x: ASPECT / 2, y: 0.5, vx: 0, vy: 0 },
    scores: { left: 0, right: 0 },
    phase: 'waiting',
    phaseUntil: null,
    lastConceder: null,
    winner: null,
  };
}

function defaultInput() {
  return { up: false, down: false, targetY: null };
}

function createInitialInputs() {
  return { left: defaultInput(), right: defaultInput() };
}

function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      left: null,
      right: null,
      state: createInitialState(),
      inputs: createInitialInputs(),
      playAgain: { left: false, right: false },
      images: { left: null, right: null },
    };
    rooms.set(roomId, room);
  }
  return room;
}

function publicRoomState(room) {
  return {
    left: room.left ? { connected: true, ready: room.playAgain.left, image: room.images.left } : null,
    right: room.right ? { connected: true, ready: room.playAgain.right, image: room.images.right } : null,
  };
}

const MAX_IMAGE_LEN = 200000;

function isValidImage(image) {
  if (typeof image !== 'string') return false;
  if (image.length > MAX_IMAGE_LEN) return false;
  return /^data:image\/(jpeg|png|webp);base64,/.test(image);
}

function sanitizeInput(raw) {
  if (typeof raw !== 'object' || raw === null) return defaultInput();
  return {
    up: Boolean(raw.up),
    down: Boolean(raw.down),
    targetY: typeof raw.targetY === 'number' && Number.isFinite(raw.targetY) ? raw.targetY : null,
  };
}

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function applyPaddleInput(currentY, input, dt) {
  if (input.targetY !== null) {
    return clamp(input.targetY, PADDLE_MIN_Y, PADDLE_MAX_Y);
  }
  let y = currentY;
  if (input.up) y -= PADDLE_SPEED * dt;
  if (input.down) y += PADDLE_SPEED * dt;
  return clamp(y, PADDLE_MIN_Y, PADDLE_MAX_Y);
}

function freezeBallAtCenter(state) {
  state.ball.x = ASPECT / 2;
  state.ball.y = 0.5;
  state.ball.vx = 0;
  state.ball.vy = 0;
}

function enterCountdown(state) {
  state.phase = 'countdown';
  state.phaseUntil = Date.now() + COUNTDOWN_MS;
  freezeBallAtCenter(state);
}

function enterPause(state) {
  state.phase = 'pause';
  state.phaseUntil = Date.now() + PAUSE_MS;
  freezeBallAtCenter(state);
}

function enterGameOver(state, winner) {
  state.winner = winner;
  state.phase = 'gameOver';
  state.phaseUntil = null;
  freezeBallAtCenter(state);
}

function kickoff(state) {
  const dir = state.lastConceder === 'right' ? 1 : -1;
  state.ball.x = ASPECT / 2;
  state.ball.y = 0.5;
  state.ball.vx = INITIAL_SPEED * dir;
  state.ball.vy = 0;
  state.phase = 'playing';
  state.phaseUntil = null;
}

function paddleBounce(state, paddleX, paddleY) {
  const dx = state.ball.x - paddleX;
  const dy = state.ball.y - paddleY;
  const dist2 = dx * dx + dy * dy;
  const minDist = BALL_RADIUS + PADDLE_RADIUS;
  if (dist2 >= minDist * minDist) return;
  const dist = Math.sqrt(dist2);
  if (dist < 1e-9) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const vDotN = state.ball.vx * nx + state.ball.vy * ny;
  if (vDotN >= 0) return;
  state.ball.vx -= 2 * vDotN * nx;
  state.ball.vy -= 2 * vDotN * ny;
  state.ball.vx *= HIT_SPEEDUP;
  state.ball.vy *= HIT_SPEEDUP;
  const overlap = minDist - dist;
  state.ball.x += nx * overlap;
  state.ball.y += ny * overlap;
}

function resetMatchState(state) {
  state.scores.left = 0;
  state.scores.right = 0;
  state.lastConceder = null;
  state.winner = null;
}

function simulate(state, inputs, dt, twoPlayersPresent) {
  state.paddles.left = applyPaddleInput(state.paddles.left, inputs.left, dt);
  state.paddles.right = applyPaddleInput(state.paddles.right, inputs.right, dt);

  if (!twoPlayersPresent) {
    if (state.phase !== 'waiting') {
      if (state.phase === 'gameOver') resetMatchState(state);
      state.phase = 'waiting';
      state.phaseUntil = null;
      freezeBallAtCenter(state);
    }
    return;
  }

  if (state.phase === 'waiting') {
    enterCountdown(state);
    return;
  }

  if (state.phase === 'countdown') {
    if (Date.now() >= state.phaseUntil) kickoff(state);
    return;
  }

  if (state.phase === 'pause') {
    if (Date.now() >= state.phaseUntil) kickoff(state);
    return;
  }

  if (state.phase === 'gameOver') {
    return;
  }

  if (state.phase === 'playing') {
    state.ball.x += state.ball.vx * dt;
    state.ball.y += state.ball.vy * dt;

    if (state.ball.y < BALL_RADIUS) {
      state.ball.y = BALL_RADIUS;
      state.ball.vy = -state.ball.vy;
    }
    if (state.ball.y > 1 - BALL_RADIUS) {
      state.ball.y = 1 - BALL_RADIUS;
      state.ball.vy = -state.ball.vy;
    }

    paddleBounce(state, PADDLE_X_LEFT, state.paddles.left);
    paddleBounce(state, PADDLE_X_RIGHT, state.paddles.right);

    if (state.ball.x < 0) {
      state.scores.right += 1;
      state.lastConceder = 'left';
      if (state.scores.right >= WIN_SCORE) enterGameOver(state, 'right');
      else enterPause(state);
    } else if (state.ball.x > ASPECT) {
      state.scores.left += 1;
      state.lastConceder = 'right';
      if (state.scores.left >= WIN_SCORE) enterGameOver(state, 'left');
      else enterPause(state);
    }
  }
}

io.on('connection', (socket) => {
  console.log(`[connect] ${socket.id}`);

  socket.on('joinRoom', ({ roomId }) => {
    if (!roomId || typeof roomId !== 'string') {
      socket.emit('joinError', { reason: 'invalid-room-id' });
      return;
    }
    roomId = roomId.toUpperCase();
    const room = getOrCreateRoom(roomId);
    let role;
    if (room.left === null) role = 'left';
    else if (room.right === null) role = 'right';
    else {
      socket.emit('joinError', { reason: 'room-full' });
      return;
    }
    room[role] = socket.id;
    room.inputs[role] = defaultInput();
    room.playAgain[role] = false;
    socket.data.roomId = roomId;
    socket.data.role = role;
    socket.join(roomId);
    socket.emit('joined', { roomId, role });
    io.to(roomId).emit('roomState', publicRoomState(room));
    console.log(`[join] ${socket.id} -> ${roomId} as ${role}`);
  });

  socket.on('setImage', ({ image } = {}) => {
    const { roomId, role } = socket.data;
    if (!roomId || !role) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (image !== null && !isValidImage(image)) return;
    room.images[role] = image;
    io.to(roomId).emit('roomState', publicRoomState(room));
  });

  socket.on('input', (raw) => {
    const { roomId, role } = socket.data;
    if (!roomId || !role) return;
    const room = rooms.get(roomId);
    if (!room) return;
    room.inputs[role] = sanitizeInput(raw);
  });

  socket.on('playAgain', () => {
    const { roomId, role } = socket.data;
    if (!roomId || !role) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (room.state.phase !== 'gameOver') return;
    room.playAgain[role] = true;
    io.to(roomId).emit('roomState', publicRoomState(room));
    if (room.playAgain.left && room.playAgain.right) {
      resetMatchState(room.state);
      room.playAgain = { left: false, right: false };
      enterCountdown(room.state);
      io.to(roomId).emit('roomState', publicRoomState(room));
    }
  });

  socket.on('disconnect', (reason) => {
    console.log(`[disconnect] ${socket.id} (${reason})`);
    const { roomId, role } = socket.data;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    room[role] = null;
    room.inputs[role] = defaultInput();
    room.playAgain[role] = false;
    room.images[role] = null;
    if (room.left === null && room.right === null) {
      rooms.delete(roomId);
      console.log(`[room] ${roomId} deleted (empty)`);
    } else {
      io.to(roomId).emit('roomState', publicRoomState(room));
    }
  });
});

let lastTickAt = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = (now - lastTickAt) / 1000;
  lastTickAt = now;
  for (const [roomId, room] of rooms) {
    const twoPlayers = room.left !== null && room.right !== null;
    simulate(room.state, room.inputs, dt, twoPlayers);
    io.to(roomId).emit('state', room.state);
  }
}, TICK_MS);

const PORT = Number(process.env.PORT) || 3000;
httpServer.listen(PORT, () => {
  console.log(`funny-bunny listening on http://localhost:${PORT}`);
});
