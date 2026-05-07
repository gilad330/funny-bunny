export function captureSelfie() {
  return new Promise((resolve) => {
    const modal = document.getElementById('selfieModal');
    const video = document.getElementById('selfieVideo');
    const preview = document.getElementById('selfiePreview');
    const captureBtn = document.getElementById('selfieCaptureBtn');
    const retakeBtn = document.getElementById('selfieRetakeBtn');
    const useBtn = document.getElementById('selfieUseBtn');
    const skipBtn = document.getElementById('selfieSkipBtn');
    const errorEl = document.getElementById('selfieError');

    let stream = null;
    let captured = null;
    let resolved = false;

    function showCaptureUI() {
      video.style.display = 'block';
      preview.style.display = 'none';
      captureBtn.style.display = 'inline-block';
      retakeBtn.style.display = 'none';
      useBtn.style.display = 'none';
    }

    function showPreviewUI() {
      video.style.display = 'none';
      preview.src = captured;
      preview.style.display = 'block';
      captureBtn.style.display = 'none';
      retakeBtn.style.display = 'inline-block';
      useBtn.style.display = 'inline-block';
    }

    function done(result) {
      if (resolved) return;
      resolved = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      modal.style.display = 'none';
      resolve(result);
    }

    captureBtn.onclick = () => {
      if (!stream) return;
      captured = captureFromVideo(video);
      showPreviewUI();
    };

    retakeBtn.onclick = () => {
      captured = null;
      showCaptureUI();
    };

    useBtn.onclick = () => done(captured);
    skipBtn.onclick = () => done(null);

    modal.style.display = 'flex';
    errorEl.style.display = 'none';
    showCaptureUI();
    captureBtn.disabled = true;

    if (!navigator.mediaDevices?.getUserMedia) {
      errorEl.textContent = 'Camera not available in this browser.';
      errorEl.style.display = 'block';
      captureBtn.style.display = 'none';
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: 480, height: 480 }, audio: false })
      .then((s) => {
        stream = s;
        video.srcObject = s;
        captureBtn.disabled = false;
      })
      .catch((err) => {
        const reason = err?.name === 'NotAllowedError'
          ? 'Camera permission denied. You can skip and use a colored circle instead.'
          : `Camera error: ${err?.message || err?.name || 'unknown'}. (Camera needs HTTPS — works on localhost, but not over LAN. Skip for now; deploy to use on your phone.)`;
        errorEl.textContent = reason;
        errorEl.style.display = 'block';
        captureBtn.style.display = 'none';
      });
  });
}

function captureFromVideo(video) {
  const canvas = document.createElement('canvas');
  const size = 200;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const sw = video.videoWidth;
  const sh = video.videoHeight;
  const cropSize = Math.min(sw, sh);
  const sx = (sw - cropSize) / 2;
  const sy = (sh - cropSize) / 2;
  ctx.translate(size, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.8);
}
