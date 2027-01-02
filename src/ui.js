const DEADZONE = 0.08;
const TOUCH_LOOK_SENSITIVITY = 0.0054;
const MOUSE_LOOK_SENSITIVITY = 0.004;
const BLOCK_PITCH = 42;
const HALF_CITY = 174;
const PARK_CENTERS = [
  [-63, -63],
  [63, 63],
  [-105, 105],
  [105, -105],
];

function haptic(ms) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore restricted vibration API errors on browsers/iOS
  }
}

function isStageRotated() {
  return window.innerWidth < window.innerHeight;
}

// Convert viewport (clientX, clientY) -> logical landscape stage coordinates (handles CSS rotate(90deg)!)
function toStageCoords(clientX, clientY) {
  if (!isStageRotated()) {
    return { x: clientX, y: clientY };
  }
  return { x: clientY, y: window.innerWidth - clientX };
}

export function createUI(hudRoot, canvasContainer, callbacks = {}) {
  hudRoot.innerHTML = `
    <div class="look-zone" id="look-zone" aria-label="Drag to rotate camera"></div>

    <div class="hud-top-bar">
      <div class="hud-top-left">
        <div class="minimap-wrap" aria-label="City radar minimap">
          <canvas id="minimap-canvas" class="minimap-canvas" width="128" height="128"></canvas>
        </div>
        <div class="hud-pill" aria-label="Performance and movement status">
          <span class="hud-stat">
            <span class="hud-stat-value" id="hud-fps">60</span>
            <span class="hud-stat-label">FPS</span>
          </span>
          <span class="hud-divider" aria-hidden="true"></span>
          <span class="hud-stat">
            <span class="hud-stat-value" id="hud-speed">0.0</span>
            <span class="hud-stat-label">m/s</span>
          </span>
          <span class="hud-divider" aria-hidden="true"></span>
          <span class="hud-stat">
            <span class="hud-stat-value" id="hud-heading">N</span>
          </span>
        </div>
      </div>

      <div class="hud-top-actions">
        <div class="quality-toggle" id="quality-toggle" role="group" aria-label="Graphics quality">
          <button type="button" class="quality-btn" data-quality="low" aria-pressed="false">Low</button>
          <button type="button" class="quality-btn" data-quality="medium" aria-pressed="false">Med</button>
          <button type="button" class="quality-btn" data-quality="high" aria-pressed="false">High</button>
        </div>
        <button
          type="button"
          id="btn-fullscreen"
          class="hud-icon-btn"
          aria-label="Lock fullscreen landscape mode"
          title="Fullscreen Landscape"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 3H5a2 2 0 0 0-2 2v3" />
            <path d="M16 3h3a2 2 0 0 1 2 2v3" />
            <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
            <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
          </svg>
        </button>
        <button
          type="button"
          id="btn-respawn"
          class="hud-icon-btn"
          aria-label="Reset player position and camera"
          title="Reset position (R)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
        </button>
      </div>
    </div>

    <div class="joystick-zone" id="joystick-zone" aria-label="Movement thumbstick">
      <div class="joystick-base">
        <span class="joystick-tick up" aria-hidden="true"></span>
        <span class="joystick-tick down" aria-hidden="true"></span>
        <span class="joystick-tick left" aria-hidden="true"></span>
        <span class="joystick-tick right" aria-hidden="true"></span>
        <div class="joystick-knob" id="joystick-knob"></div>
      </div>
    </div>

    <div class="action-pad">
      <button
        type="button"
        id="btn-sprint"
        class="action-btn btn-sprint"
        aria-label="Toggle sprint"
        aria-pressed="false"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M13 2L4.5 13.5h5.2L9 22l9.5-11.5h-5.2L13 2z" />
        </svg>
        <span class="action-btn-label">Sprint</span>
      </button>

      <button
        type="button"
        id="btn-jump"
        class="action-btn btn-jump"
        aria-label="Jump"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 19V6" />
          <path d="M5.5 12.5L12 6l6.5 6.5" />
        </svg>
        <span class="action-btn-label">Jump</span>
      </button>
    </div>

    <div class="desktop-hint" aria-hidden="true">
      WASD Move · Shift Sprint · Space Jump · Drag Look · R Reset
    </div>
  `;

  const lookZone = hudRoot.querySelector('#look-zone');
  const joyZone = hudRoot.querySelector('#joystick-zone');
  const joyKnob = hudRoot.querySelector('#joystick-knob');
  const btnSprint = hudRoot.querySelector('#btn-sprint');
  const btnJump = hudRoot.querySelector('#btn-jump');
  const btnRespawn = hudRoot.querySelector('#btn-respawn');
  const btnFullscreen = hudRoot.querySelector('#btn-fullscreen');
  const qualityToggle = hudRoot.querySelector('#quality-toggle');
  const qualityBtns = Array.from(qualityToggle.querySelectorAll('.quality-btn'));
  const minimapCanvas = hudRoot.querySelector('#minimap-canvas');
  const minimapCtx = minimapCanvas.getContext('2d');
  const fpsEl = hudRoot.querySelector('#hud-fps');
  const speedEl = hudRoot.querySelector('#hud-speed');
  const headingEl = hudRoot.querySelector('#hud-heading');
  let minimapIntervalMs = 45;

  // Touch & pointer state (independent pointerId per control for seamless multi-touch)
  let joyPointerId = null;
  let joyCenterX = 0;
  let joyCenterY = 0;
  let joyMaxRadius = 46;
  let joyX = 0;
  let joyY = 0;

  let lookPointerId = null;
  let lookPointerType = 'touch';
  let lastLookX = 0;
  let lastLookY = 0;
  let lookDeltaX = 0;
  let lookDeltaY = 0;

  let sprintToggled = false;
  let jumpQueued = false;

  // Desktop keyboard fallback
  const keys = new Set();
  const keyMoveState = { x: 0, y: 0 };

  const syncJoystickBounds = () => {
    const rect = joyZone.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const center = toStageCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
    joyCenterX = center.x;
    joyCenterY = center.y;
    const diameter = isStageRotated() ? rect.height : rect.width;
    joyMaxRadius = Math.max(28, diameter * 0.36);
  };

  const setSprintVisual = () => {
    const active = sprintToggled || keys.has('ShiftLeft') || keys.has('ShiftRight');
    btnSprint.classList.toggle('is-active', active);
    btnSprint.setAttribute('aria-pressed', active ? 'true' : 'false');
  };

  const resetJoystick = () => {
    joyPointerId = null;
    joyX = 0;
    joyY = 0;
    joyZone.classList.remove('is-active');
    joyKnob.style.transform = 'translate(-50%, -50%)';
  };

  const updateJoystickFromEvent = (e) => {
    const pt = toStageCoords(e.clientX, e.clientY);
    const dx = pt.x - joyCenterX;
    const dy = pt.y - joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, joyMaxRadius);
    const scale = dist > 0.001 ? clampedDist / dist : 0;
    const kx = dx * scale;
    const ky = dy * scale;

    joyKnob.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;

    const norm = clampedDist / joyMaxRadius;
    if (norm < DEADZONE) {
      joyX = 0;
      joyY = 0;
    } else {
      const remapped = (norm - DEADZONE) / (1 - DEADZONE);
      const nx = dx / (dist || 1);
      const ny = dy / (dist || 1);
      joyX = nx * remapped;
      joyY = -ny * remapped; // stage up -> +1 forward
    }
  };

  const onJoyDown = (e) => {
    if (joyPointerId !== null) return;
    e.preventDefault();
    e.stopPropagation();

    syncJoystickBounds();
    joyPointerId = e.pointerId;
    joyZone.classList.add('is-active');
    try {
      joyZone.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    updateJoystickFromEvent(e);
  };

  const onJoyMove = (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    updateJoystickFromEvent(e);
  };

  const onJoyUp = (e) => {
    if (e.pointerId !== joyPointerId) return;
    resetJoystick();
  };

  // Camera look drag (touch on right zone; mouse drag anywhere on canvas/look zone)
  const beginLook = (e, targetEl) => {
    if (lookPointerId !== null || e.pointerId === joyPointerId) return;
    e.preventDefault();
    lookPointerId = e.pointerId;
    lookPointerType = e.pointerType || 'touch';
    const pt = toStageCoords(e.clientX, e.clientY);
    lastLookX = pt.x;
    lastLookY = pt.y;
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const onLookDownZone = (e) => {
    beginLook(e, lookZone);
  };

  const onLookDownCanvas = (e) => {
    if (e.pointerType === 'mouse' && e.button === 0) {
      beginLook(e, canvasContainer);
    } else if (e.pointerType === 'touch') {
      const stageW = isStageRotated() ? window.innerHeight : window.innerWidth;
      const pt = toStageCoords(e.clientX, e.clientY);
      if (pt.x >= stageW * 0.44) {
        beginLook(e, canvasContainer);
      }
    }
  };

  const onLookMove = (e) => {
    if (e.pointerId !== lookPointerId) return;
    e.preventDefault();
    const pt = toStageCoords(e.clientX, e.clientY);
    const dx = pt.x - lastLookX;
    const dy = pt.y - lastLookY;
    lastLookX = pt.x;
    lastLookY = pt.y;
    const sens = lookPointerType === 'mouse' ? MOUSE_LOOK_SENSITIVITY : TOUCH_LOOK_SENSITIVITY;
    lookDeltaX += dx * sens;
    lookDeltaY += dy * sens;
  };

  const onLookEnd = (e) => {
    if (e.pointerId !== lookPointerId) return;
    lookPointerId = null;
  };

  // Jump button
  const onJumpDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    jumpQueued = true;
    btnJump.classList.add('is-pressed');
    haptic(10);
  };

  const onJumpUp = () => {
    btnJump.classList.remove('is-pressed');
  };

  // Sprint toggle button (tap to toggle ON/OFF)
  const onSprintDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    sprintToggled = !sprintToggled;
    btnSprint.classList.add('is-pressed');
    setSprintVisual();
    haptic(8);
  };

  const onSprintUp = () => {
    btnSprint.classList.remove('is-pressed');
  };

  // Respawn button
  const onRespawnClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    sprintToggled = false;
    setSprintVisual();
    haptic(12);
    if (callbacks.onRespawn) callbacks.onRespawn();
  };

  // Optional one-tap fullscreen + hardware landscape lock (Android Chrome / supported browsers)
  const onFullscreenClick = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    haptic(10);
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        if (screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape');
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Gracefully ignored on browsers that restrict orientation lock (e.g., iOS Safari / desktop)
    }
  };

  // Keyboard fallback
  const updateKeyMove = () => {
    let x = 0;
    let y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    keyMoveState.x = x;
    keyMoveState.y = y;
  };

  const onKeyDown = (e) => {
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (e.code === 'Space' && !e.repeat) {
      jumpQueued = true;
      btnJump.classList.add('is-pressed');
    }
    if (e.code === 'KeyR' && !e.repeat) {
      sprintToggled = false;
      if (callbacks.onRespawn) callbacks.onRespawn();
    }
    keys.add(e.code);
    updateKeyMove();
    setSprintVisual();
  };

  const onKeyUp = (e) => {
    keys.delete(e.code);
    if (e.code === 'Space') {
      btnJump.classList.remove('is-pressed');
    }
    updateKeyMove();
    setSprintVisual();
  };

  const resetAllInputs = () => {
    resetJoystick();
    lookPointerId = null;
    lookDeltaX = 0;
    lookDeltaY = 0;
    keys.clear();
    keyMoveState.x = 0;
    keyMoveState.y = 0;
    btnJump.classList.remove('is-pressed');
    btnSprint.classList.remove('is-pressed');
    setSprintVisual();
  };

  // Re-sync joystick coordinates cleanly and clear stale drag deltas after resize/rotation
  const onLayoutChange = () => {
    syncJoystickBounds();
    lookPointerId = null;
    lookDeltaX = 0;
    lookDeltaY = 0;
    if (joyPointerId !== null) {
      resetJoystick();
    }
  };

  const onVisibilityChange = () => {
    if (document.hidden) resetAllInputs();
  };

  // Prevent accidental pinch-zoom, double-tap zoom, scroll, and long-press menus during play
  const onPreventDefault = (e) => {
    e.preventDefault();
  };
  const onTouchMoveGuard = (e) => {
    if (e.touches && e.touches.length > 1) {
      e.preventDefault();
    }
  };

  // Attach listeners
  joyZone.addEventListener('pointerdown', onJoyDown);
  joyZone.addEventListener('pointermove', onJoyMove);
  joyZone.addEventListener('pointerup', onJoyUp);
  joyZone.addEventListener('pointercancel', onJoyUp);
  joyZone.addEventListener('lostpointercapture', onJoyUp);

  lookZone.addEventListener('pointerdown', onLookDownZone);
  lookZone.addEventListener('pointermove', onLookMove);
  lookZone.addEventListener('pointerup', onLookEnd);
  lookZone.addEventListener('pointercancel', onLookEnd);
  lookZone.addEventListener('lostpointercapture', onLookEnd);

  canvasContainer.addEventListener('pointerdown', onLookDownCanvas);
  canvasContainer.addEventListener('pointermove', onLookMove);
  canvasContainer.addEventListener('pointerup', onLookEnd);
  canvasContainer.addEventListener('pointercancel', onLookEnd);
  canvasContainer.addEventListener('lostpointercapture', onLookEnd);

  btnJump.addEventListener('pointerdown', onJumpDown);
  btnJump.addEventListener('pointerup', onJumpUp);
  btnJump.addEventListener('pointercancel', onJumpUp);
  btnJump.addEventListener('pointerleave', onJumpUp);

  btnSprint.addEventListener('pointerdown', onSprintDown);
  btnSprint.addEventListener('pointerup', onSprintUp);
  btnSprint.addEventListener('pointercancel', onSprintUp);
  btnSprint.addEventListener('pointerleave', onSprintUp);

  const setQuality = (tier, nextMinimapMs) => {
    if (typeof nextMinimapMs === 'number' && nextMinimapMs > 0) {
      minimapIntervalMs = nextMinimapMs;
    }
    for (const btn of qualityBtns) {
      const active = btn.dataset.quality === tier;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  };

  const onQualityClick = (e) => {
    const btn = e.target.closest('.quality-btn');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const tier = btn.dataset.quality;
    if (!tier) return;
    haptic(8);
    if (callbacks.onQualityChange) callbacks.onQualityChange(tier);
  };

  btnRespawn.addEventListener('pointerdown', onRespawnClick);
  btnFullscreen.addEventListener('pointerdown', onFullscreenClick);
  qualityToggle.addEventListener('pointerdown', onQualityClick);
  if (callbacks.initialQuality) {
    setQuality(callbacks.initialQuality);
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', resetAllInputs);
  window.addEventListener('resize', onLayoutChange);
  window.addEventListener('orientationchange', onLayoutChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('gesturestart', onPreventDefault, { passive: false });
  document.addEventListener('gesturechange', onPreventDefault, { passive: false });
  document.addEventListener('touchmove', onTouchMoveGuard, { passive: false });
  hudRoot.addEventListener('contextmenu', onPreventDefault);
  canvasContainer.addEventListener('contextmenu', onPreventDefault);

  syncJoystickBounds();

  let lastFpsStr = '';
  let lastSpeedStr = '';
  let lastHeadingStr = '';
  let lastMinimapTime = 0;

  const getInput = () => {
    const moveX = joyPointerId !== null ? joyX : keyMoveState.x;
    const moveY = joyPointerId !== null ? joyY : keyMoveState.y;
    const shiftHeld = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const jumpPressed = jumpQueued;
    jumpQueued = false;

    return {
      moveX,
      moveY,
      sprint: sprintToggled || shiftHeld,
      jumpPressed,
    };
  };

  const consumeLookDelta = () => {
    const dx = lookDeltaX;
    const dy = lookDeltaY;
    lookDeltaX = 0;
    lookDeltaY = 0;
    return { dx, dy };
  };

  const updateStats = ({ fps, speed, heading }) => {
    const fpsStr = String(Math.round(fps));
    const speedStr = speed.toFixed(1);
    if (fpsStr !== lastFpsStr) {
      lastFpsStr = fpsStr;
      fpsEl.textContent = fpsStr;
    }
    if (speedStr !== lastSpeedStr) {
      lastSpeedStr = speedStr;
      speedEl.textContent = speedStr;
    }
    if (heading !== lastHeadingStr) {
      lastHeadingStr = heading;
      headingEl.textContent = heading;
    }
  };

  // GTA-style rotating circular radar minimap (throttled per quality preset for smooth mobile frame pacing)
  const updateMinimap = (tel, traffic) => {
    if (!minimapCtx || !tel) return;
    const now = performance.now();
    if (now - lastMinimapTime < minimapIntervalMs) return;
    lastMinimapTime = now;

    const ctx = minimapCtx;
    const size = 128;
    const cx = size / 2;
    const cy = size / 2;
    const rad = 58;
    const scale = 0.56; // pixels per meter (~103 m visible radius)

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();

    // Base dark ocean/coastal backdrop matching dusk city tone
    ctx.fillStyle = '#21303b';
    ctx.fillRect(0, 0, size, size);

    // Rotate map world opposite camera yaw so UP always matches look direction
    ctx.translate(cx, cy);
    ctx.rotate(tel.camYaw);
    ctx.translate(-tel.x * scale, -tel.z * scale);

    // City landmass block plate
    ctx.fillStyle = '#2f343b';
    ctx.fillRect(-HALF_CITY * scale, -HALF_CITY * scale, HALF_CITY * 2 * scale, HALF_CITY * 2 * scale);

    // Green pocket parks
    ctx.fillStyle = '#33523b';
    for (const [px, pz] of PARK_CENTERS) {
      ctx.fillRect((px - 15) * scale, (pz - 15) * scale, 30 * scale, 30 * scale);
    }

    // Road grid avenues
    ctx.fillStyle = '#5e6570';
    for (let r = 0; r <= 8; r++) {
      const coord = (-HALF_CITY + 6 + r * BLOCK_PITCH) * scale;
      ctx.fillRect(coord - 3.3, -HALF_CITY * scale, 6.6, HALF_CITY * 2 * scale);
      ctx.fillRect(-HALF_CITY * scale, coord - 3.3, HALF_CITY * 2 * scale, 6.6);
    }

    // Subtle central boulevard highlight
    ctx.fillStyle = 'rgba(130, 198, 138, 0.22)';
    ctx.fillRect(-3.4, -HALF_CITY * scale, 6.8, HALF_CITY * 2 * scale);

    // Live cruising traffic car blips
    if (traffic) {
      for (let i = 0; i < traffic.length; i++) {
        const car = traffic[i];
        ctx.fillStyle = i === 0 || i === 2 ? '#f5c23b' : 'rgba(235, 240, 248, 0.85)';
        ctx.beginPath();
        ctx.arc(car.x * scale, car.z * scale, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Subtle player view cone + crisp white chevron at center
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 22, -Math.PI * 0.68, -Math.PI * 0.32);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7.5);
    ctx.lineTo(cx + 5.5, cy + 5.5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 5.5, cy + 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Thin GTA-style green health & cyan armor outer ring segments
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.65)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad + 2.5, 0, Math.PI * 2);
    ctx.stroke();

    // Health arc (left-bottom green)
    ctx.strokeStyle = '#4bb86b';
    ctx.beginPath();
    ctx.arc(cx, cy, rad + 2.5, Math.PI * 0.56, Math.PI * 0.98);
    ctx.stroke();

    // Armor arc (right-bottom cyan-blue)
    ctx.strokeStyle = '#45a8d6';
    ctx.beginPath();
    ctx.arc(cx, cy, rad + 2.5, Math.PI * 0.02, Math.PI * 0.44);
    ctx.stroke();

    // Orbiting North ('N') badge along rim matching rotated heading
    const nAngle = -Math.PI / 2 + tel.camYaw;
    const nx = cx + Math.cos(nAngle) * (rad - 6);
    const ny = cy + Math.sin(nAngle) * (rad - 6);
    ctx.fillStyle = '#0d131c';
    ctx.beginPath();
    ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 9.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  };

  const dispose = () => {
    joyZone.removeEventListener('pointerdown', onJoyDown);
    joyZone.removeEventListener('pointermove', onJoyMove);
    joyZone.removeEventListener('pointerup', onJoyUp);
    joyZone.removeEventListener('pointercancel', onJoyUp);
    joyZone.removeEventListener('lostpointercapture', onJoyUp);

    lookZone.removeEventListener('pointerdown', onLookDownZone);
    lookZone.removeEventListener('pointermove', onLookMove);
    lookZone.removeEventListener('pointerup', onLookEnd);
    lookZone.removeEventListener('pointercancel', onLookEnd);
    lookZone.removeEventListener('lostpointercapture', onLookEnd);

    canvasContainer.removeEventListener('pointerdown', onLookDownCanvas);
    canvasContainer.removeEventListener('pointermove', onLookMove);
    canvasContainer.removeEventListener('pointerup', onLookEnd);
    canvasContainer.removeEventListener('pointercancel', onLookEnd);
    canvasContainer.removeEventListener('lostpointercapture', onLookEnd);

    btnJump.removeEventListener('pointerdown', onJumpDown);
    btnJump.removeEventListener('pointerup', onJumpUp);
    btnJump.removeEventListener('pointercancel', onJumpUp);
    btnJump.removeEventListener('pointerleave', onJumpUp);

    btnSprint.removeEventListener('pointerdown', onSprintDown);
    btnSprint.removeEventListener('pointerup', onSprintUp);
    btnSprint.removeEventListener('pointercancel', onSprintUp);
    btnSprint.removeEventListener('pointerleave', onSprintUp);

    btnRespawn.removeEventListener('pointerdown', onRespawnClick);
    btnFullscreen.removeEventListener('pointerdown', onFullscreenClick);
    qualityToggle.removeEventListener('pointerdown', onQualityClick);

    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', resetAllInputs);
    window.removeEventListener('resize', onLayoutChange);
    window.removeEventListener('orientationchange', onLayoutChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('gesturestart', onPreventDefault);
    document.removeEventListener('gesturechange', onPreventDefault);
    document.removeEventListener('touchmove', onTouchMoveGuard);
    hudRoot.removeEventListener('contextmenu', onPreventDefault);
    canvasContainer.removeEventListener('contextmenu', onPreventDefault);
  };

  return {
    getInput,
    consumeLookDelta,
    updateStats,
    updateMinimap,
    setQuality,
    dispose,
  };
}
