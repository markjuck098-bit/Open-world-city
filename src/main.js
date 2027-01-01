import './style.css';
import * as THREE from 'three';
import { createCity } from './city.js';
import { createPlayer } from './player.js';
import { createUI } from './ui.js';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 4;
const SHADOW_RANGE = 42;
const SHADOW_MAP_SIZE = 1024;
const SUN_DIR = new THREE.Vector3(0.56, 0.72, 0.41).normalize();

const canvasContainer = document.getElementById('canvas-container');
const hudRoot = document.getElementById('hud');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingStatus = document.getElementById('loading-status');
const errorOverlay = document.getElementById('error-overlay');
const errorMessage = document.getElementById('error-message');

function showError(message) {
  loadingOverlay.classList.add('is-hidden');
  errorMessage.textContent = message;
  errorOverlay.classList.remove('hidden');
}

async function bootstrap() {
  loadingStatus.textContent = 'Initializing Rapier3D physics…';
  const rapierModule = await import('@dimforge/rapier3d-compat');
  const RAPIER = rapierModule.default ?? rapierModule;
  await RAPIER.init();

  loadingStatus.textContent = 'Building Sunny Bay City…';
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  world.timestep = FIXED_DT;

  // WebGL2 renderer tuned for smooth 60 FPS on mobile screens
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvasContainer.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc5e4f8);
  scene.fog = new THREE.Fog(0xd8eefc, 92, 290);

  const isPortraitInitial = window.innerWidth < window.innerHeight;
  const camera = new THREE.PerspectiveCamera(
    isPortraitInitial ? 68 : 58,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.2,
    520
  );

  // Sunlit coastal daylight lighting rig
  const hemiLight = new THREE.HemisphereLight(0xdaf0ff, 0x9b9282, 1.15);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5de, 1.9);
  sunLight.position.copy(SUN_DIR).multiplyScalar(85);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  sunLight.shadow.camera.left = -SHADOW_RANGE;
  sunLight.shadow.camera.right = SHADOW_RANGE;
  sunLight.shadow.camera.top = SHADOW_RANGE;
  sunLight.shadow.camera.bottom = -SHADOW_RANGE;
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 210;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Subtle fill bounce opposite the sun so shaded facades remain colorful and legible
  const fillLight = new THREE.DirectionalLight(0xc2e2fa, 0.52);
  fillLight.position.set(-SUN_DIR.x * 50, 28, -SUN_DIR.z * 50);
  scene.add(fillLight);

  // Build modular world, player, and touch HUD
  const city = createCity(scene, world, RAPIER, SUN_DIR);
  const player = createPlayer(scene, world, RAPIER, camera, city.spawnPosition);
  const ui = createUI(hudRoot, canvasContainer, {
    onRespawn: () => {
      player.respawn();
    },
  });

  // Step once so ground raycasts settle before first visual frame
  world.step();
  player.fixedUpdate(FIXED_DT, { moveX: 0, moveY: 0, sprint: false, jumpPressed: false });
  player.updateVisuals(FIXED_DT, 0, 0);

  // Keep directional shadow frustum texel-snapped around the player
  const texelWorldSize = (SHADOW_RANGE * 2) / SHADOW_MAP_SIZE;
  const updateSunShadowFollow = (px, pz) => {
    const snapX = Math.floor(px / texelWorldSize) * texelWorldSize;
    const snapZ = Math.floor(pz / texelWorldSize) * texelWorldSize;
    sunLight.target.position.set(snapX, 0, snapZ);
    sunLight.position.set(
      snapX + SUN_DIR.x * 85,
      SUN_DIR.y * 85,
      snapZ + SUN_DIR.z * 85
    );
  };

  // Resize & orientation handling
  const handleResize = () => {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => {
    setTimeout(handleResize, 120);
  });

  // Graceful WebGL context recovery
  let contextLost = false;
  const onContextLost = (e) => {
    e.preventDefault();
    contextLost = true;
  };
  const onContextRestored = () => {
    contextLost = false;
    handleResize();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

  // Timing & loop state (uses performance.now() instead of deprecated THREE.Clock)
  let accumulator = 0;
  let lastTime = performance.now();
  let fpsTimer = 0;
  let fpsFrames = 0;
  let smoothedFps = 60;
  let isPaused = document.hidden;
  let rafId = 0;

  const onVisibility = () => {
    isPaused = document.hidden;
    lastTime = performance.now();
    accumulator = 0;
  };
  document.addEventListener('visibilitychange', onVisibility);

  // Lightweight read-only debug telemetry for verification without console spam
  window.__GAME_DEBUG__ = {
    get ready() {
      return true;
    },
    get fps() {
      return Math.round(smoothedFps);
    },
    get city() {
      return city.stats;
    },
    get player() {
      return player.getTelemetry();
    },
    get render() {
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      };
    },
  };

  // Render first frame & smoothly reveal viewport
  const startTel = player.getTelemetry();
  updateSunShadowFollow(startTel.x, startTel.z);
  renderer.render(scene, camera);
  requestAnimationFrame(() => {
    loadingOverlay.classList.add('is-hidden');
  });

  const frame = (now) => {
    rafId = requestAnimationFrame(frame);
    if (isPaused || contextLost) return;

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);

    // Fixed-timestep physics accumulator
    accumulator += dt;
    let steps = 0;
    let consumedJumpThisFrame = false;

    const frameInput = ui.getInput();
    while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      player.fixedUpdate(FIXED_DT, {
        moveX: frameInput.moveX,
        moveY: frameInput.moveY,
        sprint: frameInput.sprint,
        jumpPressed: frameInput.jumpPressed && !consumedJumpThisFrame,
      });
      consumedJumpThisFrame = true;
      world.step();
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_SUBSTEPS) {
      accumulator = 0;
    }

    const { dx, dy } = ui.consumeLookDelta();
    player.updateVisuals(dt, dx, dy);

    const tel = player.getTelemetry();
    updateSunShadowFollow(tel.x, tel.z);

    renderer.render(scene, camera);

    // Smooth FPS readout (updates DOM ~4× per second)
    fpsFrames++;
    fpsTimer += rawDt > 0 ? Math.min(rawDt, 0.25) : FIXED_DT;
    if (fpsTimer >= 0.25) {
      const instant = fpsFrames / fpsTimer;
      smoothedFps = smoothedFps * 0.55 + instant * 0.45;
      fpsFrames = 0;
      fpsTimer = 0;
    }
    ui.updateStats({
      fps: smoothedFps,
      speed: tel.speed,
      heading: tel.heading,
    });
  };

  rafId = requestAnimationFrame(frame);

  // Clean up on pagehide/unload
  window.addEventListener(
    'beforeunload',
    () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      ui.dispose();
      player.dispose();
      city.dispose();
      world.free();
      renderer.dispose();
    },
    { once: true }
  );
}

bootstrap().catch((err) => {
  showError(err instanceof Error ? err.message : String(err));
});
