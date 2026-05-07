import { initRenderer } from './render.js';
import { captureSelfie } from './selfie.js';

const ASPECT = 16 / 9;

const statusEl = document.getElementById('status');
const roomIdEl = document.getElementById('roomId');
const youEl = document.getElementById('you');
const opponentEl = document.getElementById('opponent');
const joinErrorEl = document.getElementById('joinError');
const copyBtn = document.getElementById('copyBtn');
const canvas = document.getElementById('game');
const countdownEl = document.getElementById('countdown');
const gameOverEl = document.getElementById('gameOver');
const gameOverTitleEl = document.getElementById('gameOverTitle');
const finalScoreEl = document.getElementById('finalScore');
const playAgainBtn = document.getElementById('playAgainBtn');
const readyStatusEl = document.getElementById('readyStatus');

let state = {
  paddles: { left: 0.5, right: 0.5 },
  ball: { x: ASPECT / 2, y: 0.5, vx: 0, vy: 0 },
  scores: { left: 0, right: 0 },
  phase: 'waiting',
  phaseUntil: null,
  lastConceder: null,
  winner: null,
};

let lastRoomState = null;
const images = { left: null, right: null };

const { draw, pixelToCourtY } = initRenderer(canvas);

function countdownLabel(remainingMs) {
  if (remainingMs > 2500) return '3';
  if (remainingMs > 1500) return '2';
  if (remainingMs > 500) return '1';
  return 'GO';
}

function updateOverlays() {
  if (state.phase === 'countdown' && state.phaseUntil) {
    const remaining = state.phaseUntil - Date.now();
    countdownEl.textContent = countdownLabel(remaining);
    countdownEl.style.display = 'flex';
  } else {
    countdownEl.style.display = 'none';
  }

  if (state.phase === 'gameOver' && state.winner) {
    const winnerLabel = state.winner === 'left' ? 'LEFT WINS' : 'RIGHT WINS';
    gameOverTitleEl.textContent = winnerLabel;
    gameOverTitleEl.style.color = state.winner === 'left' ? '#88aaff' : '#ffaa88';
    finalScoreEl.textContent = `${state.scores.left} — ${state.scores.right}`;

    const myReady = myRole && lastRoomState?.[myRole]?.ready;
    const oppRole = myRole === 'left' ? 'right' : 'left';
    const oppReady = lastRoomState?.[oppRole]?.ready;
    const oppConnected = lastRoomState?.[oppRole]?.connected;

    if (myReady) {
      playAgainBtn.disabled = true;
      playAgainBtn.textContent = 'Ready';
    } else {
      playAgainBtn.disabled = false;
      playAgainBtn.textContent = 'Play Again';
    }

    if (!oppConnected) {
      readyStatusEl.innerHTML = '<span class="pending">Opponent disconnected</span>';
    } else if (oppReady) {
      readyStatusEl.innerHTML = '<span class="ready">Opponent ready</span>';
    } else {
      readyStatusEl.innerHTML = '<span class="pending">Waiting for opponent…</span>';
    }

    gameOverEl.style.display = 'flex';
  } else {
    gameOverEl.style.display = 'none';
  }
}

function loop() {
  draw(state, images);
  updateOverlays();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function generateRoomId() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

const url = new URL(window.location.href);
let roomId = url.searchParams.get('room');
if (!roomId) {
  roomId = generateRoomId();
} else {
  roomId = roomId.toUpperCase();
}
if (url.searchParams.get('room') !== roomId) {
  url.searchParams.set('room', roomId);
  window.history.replaceState({}, '', url);
}
roomIdEl.textContent = roomId;

let myRole = null;

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(window.location.href);
    copyBtn.textContent = 'Copied!';
    setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 1500);
  } catch {
    copyBtn.textContent = 'Copy failed';
  }
});

const socket = io();

socket.on('connect', () => {
  statusEl.textContent = `Connected · id: ${socket.id}`;
  statusEl.className = 'connected';
  socket.emit('joinRoom', { roomId });
});

socket.on('disconnect', (reason) => {
  statusEl.textContent = `Disconnected (${reason})`;
  statusEl.className = 'disconnected';
});

socket.on('joined', async ({ role }) => {
  myRole = role;
  youEl.textContent = role === 'left' ? 'Left' : 'Right';
  youEl.className = role === 'left' ? 'role-left' : 'role-right';
  joinErrorEl.textContent = '';

  const dataUrl = await captureSelfie();
  if (dataUrl) {
    socket.emit('setImage', { image: dataUrl });
  }
});

socket.on('joinError', ({ reason }) => {
  if (reason === 'room-full') {
    joinErrorEl.textContent = 'Room is full (2/2 players already in)';
  } else {
    joinErrorEl.textContent = `Could not join: ${reason}`;
  }
});

socket.on('state', (s) => {
  state = s;
});

socket.on('roomState', (room) => {
  lastRoomState = room;
  images.left = room.left?.image ?? null;
  images.right = room.right?.image ?? null;
  if (!myRole) return;
  const opponentRole = myRole === 'left' ? 'right' : 'left';
  const opponent = room[opponentRole];
  if (opponent && opponent.connected) {
    opponentEl.textContent = 'Connected';
    opponentEl.className = 'ok';
  } else {
    opponentEl.textContent = 'Waiting…';
    opponentEl.className = 'pending';
  }
});

playAgainBtn.addEventListener('click', () => {
  socket.emit('playAgain');
});

const input = { up: false, down: false, targetY: null };

function sendInput() {
  socket.emit('input', input);
}

document.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.key === 'p' || e.key === 'P') { input.up = true; input.targetY = null; sendInput(); }
  if (e.key === 'l' || e.key === 'L') { input.down = true; input.targetY = null; sendInput(); }
});

document.addEventListener('keyup', (e) => {
  if (e.key === 'p' || e.key === 'P') { input.up = false; sendInput(); }
  if (e.key === 'l' || e.key === 'L') { input.down = false; sendInput(); }
});

let touchAnchor = null;

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (!myRole || e.touches.length === 0) return;
  const t = e.touches[0];
  touchAnchor = {
    fingerY: pixelToCourtY(t.clientY),
    paddleY: state.paddles[myRole],
  };
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (!myRole || !touchAnchor || e.touches.length === 0) return;
  const t = e.touches[0];
  const fingerY = pixelToCourtY(t.clientY);
  input.targetY = touchAnchor.paddleY + (fingerY - touchAnchor.fingerY);
  input.up = false;
  input.down = false;
  sendInput();
}, { passive: false });

function endTouch() {
  touchAnchor = null;
  if (input.targetY !== null) {
    input.targetY = null;
    sendInput();
  }
}

canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);
