const DEADZONE = 0.08;
const TOUCH_LOOK_SENSITIVITY = 0.0054;
const MOUSE_LOOK_SENSITIVITY = 0.004;

function haptic(ms) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore restricted vibration API errors on browsers/iOS
  }
}

export function createUI(hudRoot, canvasContainer, callbacks = {}) {
  hudRoot.innerHTML = `
    <div class="look-zone" id="look-zone" aria-label="Drag to rotate camera"></div>

    <div class="hud-top-bar">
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

      <div class="hud-top-actions">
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

    <div class="rotate-prompt" id="rotate-prompt" role="status" aria-live="polite">
      <svg class="rotate-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="6" y="3" width="12" height="18" rx="2" />
        <path d="M12 18h.01" />
      </svg>
      <span>Rotate phone for best 16:9 experience</span>
      <button
        type="button"
        id="btn-dismiss-rotate"
        class="rotate-dismiss-btn"
        aria-label="Dismiss rotate prompt"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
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
  const rotatePrompt = hudRoot.querySelector('#rotate-prompt');
  const btnDismissRotate = hudRoot.querySelector('#btn-dismiss-rotate');
  const fpsEl = hudRoot.querySelector('#hud-fps');
  const speedEl = hudRoot.querySelector('#hud-speed');
  const headingEl = hudRoot.querySelector('#hud-heading');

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
    joyCenterX = rect.left + rect.width / 2;
    joyCenterY = rect.top + rect.height / 2;
    joyMaxRadius = Math.max(28, rect.width * 0.36);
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
    const dx = e.clientX - joyCenterX;
    const dy = e.clientY - joyCenterY;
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
      joyY = -ny * remapped; // screen up -> +1 forward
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
    lastLookX = e.clientX;
    lastLookY = e.clientY;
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
      // Also allow dragging directly across the right side of the letterboxed canvas
      const rect = canvasContainer.getBoundingClientRect();
      if (e.clientX >= rect.left + rect.width * 0.44) {
        beginLook(e, canvasContainer);
      }
    }
  };

  const onLookMove = (e) => {
    if (e.pointerId !== lookPointerId) return;
    e.preventDefault();
    const dx = e.clientX - lastLookX;
    const dy = e.clientY - lastLookY;
    lastLookX = e.clientX;
    lastLookY = e.clientY;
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

  // Dismissible portrait rotation hint
  const onDismissRotate = (e) => {
    e.preventDefault();
    e.stopPropagation();
    rotatePrompt.classList.add('is-dismissed');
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

  btnRespawn.addEventListener('pointerdown', onRespawnClick);
  btnDismissRotate.addEventListener('click', onDismissRotate);
  btnDismissRotate.addEventListener('pointerdown', (e) => e.stopPropagation());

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
    btnDismissRotate.removeEventListener('click', onDismissRotate);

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
    dispose,
  };
}
