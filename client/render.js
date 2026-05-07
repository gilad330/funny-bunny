const ASPECT = 16 / 9;
const PADDLE_RADIUS = 0.10;
const PADDLE_X_LEFT = 0.05 * ASPECT;
const PADDLE_X_RIGHT = 0.95 * ASPECT;
const BALL_RADIUS = 0.02;

const COLOR_BG = '#000';
const COLOR_COURT = '#0e1018';
const COLOR_CENTER = '#2a2e3a';
const COLOR_SCORE = '#3a3f50';
const COLOR_LEFT = '#88aaff';
const COLOR_RIGHT = '#ffaa88';
const COLOR_BALL = '#ffffff';

export function initRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let viewportW = 0;
  let viewportH = 0;
  const imageCache = new Map();

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    viewportW = rect.width;
    viewportH = rect.height;
    canvas.width = Math.round(viewportW * dpr);
    canvas.height = Math.round(viewportH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener('resize', resize);

  function getCourtRect() {
    if (viewportW / viewportH > ASPECT) {
      const h = viewportH;
      const w = h * ASPECT;
      return { x: (viewportW - w) / 2, y: 0, w, h };
    }
    const w = viewportW;
    const h = w / ASPECT;
    return { x: 0, y: (viewportH - h) / 2, w, h };
  }

  function drawCircle(cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function getCachedImage(dataUrl) {
    if (!dataUrl) return null;
    let img = imageCache.get(dataUrl);
    if (!img) {
      img = new Image();
      img.src = dataUrl;
      imageCache.set(dataUrl, img);
    }
    return img;
  }

  function drawPaddle(cx, cy, r, dataUrl, color) {
    const img = getCachedImage(dataUrl);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(2, r * 0.06);
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      drawCircle(cx, cy, r);
    }
  }

  function pixelToCourtY(clientY) {
    const court = getCourtRect();
    if (court.h === 0) return 0.5;
    return (clientY - court.y) / court.h;
  }

  function draw(state, images) {
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, viewportW, viewportH);

    const court = getCourtRect();
    const u = court.h;

    ctx.save();
    ctx.translate(court.x, court.y);

    ctx.fillStyle = COLOR_COURT;
    ctx.fillRect(0, 0, court.w, court.h);

    ctx.strokeStyle = COLOR_CENTER;
    ctx.setLineDash([8, 12]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(court.w / 2, 0);
    ctx.lineTo(court.w / 2, court.h);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = COLOR_SCORE;
    ctx.font = `bold ${Math.round(0.18 * u)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(String(state.scores.left), court.w * 0.30, 0.05 * u);
    ctx.fillText(String(state.scores.right), court.w * 0.70, 0.05 * u);

    drawPaddle(PADDLE_X_LEFT * u, state.paddles.left * u, PADDLE_RADIUS * u, images?.left, COLOR_LEFT);
    drawPaddle(PADDLE_X_RIGHT * u, state.paddles.right * u, PADDLE_RADIUS * u, images?.right, COLOR_RIGHT);

    ctx.fillStyle = COLOR_BALL;
    drawCircle(state.ball.x * u, state.ball.y * u, BALL_RADIUS * u);

    ctx.restore();
  }

  return { draw, pixelToCourtY };
}
