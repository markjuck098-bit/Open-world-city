import './style.css';
import * as THREE from 'three';
import { createCity } from './city.js';
import { createPlayer } from './player.js';
import { createUI } from './ui.js';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 4;
const QUALITY_STORAGE_KEY = 'sbc_quality';

const QUALITY_PRESETS = {
  low: {
    dprCap: 1.0,
    shadows: false,
    shadowSize: 512,
    shadowRange: 28,
    envIntensity: 0.45,
    fogNear: 58,
    fogFar: 205,
    exposure: 1.12,
    minimapMs: 120,
  },
  medium: {
    dprCap: 1.5,
    shadows: true,
    shadowSize: 1024,
    shadowRange: 36,
    envIntensity: 0.68,
    fogNear: 72,
    fogFar: 248,
    exposure: 1.08,
    minimapMs: 65,
  },
  high: {
    dprCap: 2.0,
    shadows: true,
    shadowSize: 2048,
    shadowRange: 48,
    envIntensity: 0.84,
    fogNear: 78,
    fogFar: 278,
    exposure: 1.08,
    minimapMs: 40,
  },
};

function getInitialQuality() {
  try {
    const saved = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (saved && QUALITY_PRESETS[saved]) return saved;
  } catch {
    // Ignore storage access errors in restricted private webviews
  }
  const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return isTouch ? 'medium' : 'high';
}

// Low coastal sunset sun sweeping diagonally ahead-left down the boulevard
const SUN_DIR = new THREE.Vector3(-0.42, 0.25, -0.87).normalize();
// Shared exact hex color across scene background, distance fog, and dusk sky dome horizon
const HORIZON_HAZE_COLOR = 0x8f7476;

function createProceduralEnvironment(renderer, sunDir, horizonHex) {
  const pmrem = new THREE.PMREMGenerator(renderer);

  const envScene = new THREE.Scene();
  const sphereGeo = new THREE.SphereGeometry(40, 24, 16);
  const sphereMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x213049) },
      uMidColor: { value: new THREE.Color(0x525d7a) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
      uGroundColor: { value: new THREE.Color(0x463a3a) },
      uSunColor: { value: new THREE.Color(0xffbf82) },
      uSunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col;
        if (d.y >= 0.0) {
          col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, d.y));
          col = mix(col, uTopColor, smoothstep(0.22, 0.85, d.y));
        } else {
          col = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.35, d.y));
        }
        float sunDot = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sunDot, 7.0) * 0.45 + smoothstep(0.985, 0.999, sunDot) * 2.4);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(sphereGeo, sphereMat));

  // Studio-style directional softbox bounce cards for crisp metallic/clearcoat/glass highlights
  const panelGeo = new THREE.PlaneGeometry(18, 9);
  const keyPanelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.55, 1.05), side: THREE.DoubleSide });
  const keyPanel = new THREE.Mesh(panelGeo, keyPanelMat);
  keyPanel.position.copy(sunDir).multiplyScalar(22);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  const rimPanelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 1.25, 1.95), side: THREE.DoubleSide });
  const rimPanel = new THREE.Mesh(panelGeo, rimPanelMat);
  rimPanel.position.set(-sunDir.x * 22, 10, -sunDir.z * 22);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  const skyCardGeo = new THREE.PlaneGeometry(24, 24);
  const skyCardMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 1.15, 1.5), side: THREE.DoubleSide });
  const skyCard = new THREE.Mesh(skyCardGeo, skyCardMat);
  skyCard.position.set(0, 26, 0);
  skyCard.rotation.x = Math.PI / 2;
  envScene.add(skyCard);

  const envRT = pmrem.fromScene(envScene, 0.03);
  sphereGeo.dispose();
  sphereMat.dispose();
  panelGeo.dispose();
  keyPanelMat.dispose();
  rimPanelMat.dispose();
  skyCardGeo.dispose();
  skyCardMat.dispose();
  pmrem.dispose();
  return envRT;
}

function getDprForPreset(preset) {
  const raw = window.devicePixelRatio || 1;
  return Math.min(raw, preset.dprCap);
}

// Logical landscape stage size (when phone is upright portrait, CSS rotates .app-root 90deg!)
function getLandscapeStageSize() {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const isPortrait = vw < vh;
  return {
    width: isPortrait ? vh : vw,
    height: isPortrait ? vw : vh,
    isPortrait,
  };
}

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

  let activeQuality = getInitialQuality();
  let activePreset = QUALITY_PRESETS[activeQuality];

  // WebGL2 renderer tuned for smooth 60 FPS on mobile screens
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(getDprForPreset(activePreset));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = activePreset.exposure;
  renderer.shadowMap.enabled = activePreset.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvasContainer.appendChild(renderer.domElement);

  const initialStage = getLandscapeStageSize();
  renderer.setSize(initialStage.width, initialStage.height, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HORIZON_HAZE_COLOR);
  // Soft rose-lavender dusk horizon haze seamlessly matching the sunset sky dome
  scene.fog = new THREE.Fog(HORIZON_HAZE_COLOR, activePreset.fogNear, activePreset.fogFar);

  // Studio + coastal dusk PMREM environment map for metallic accents, clearcoat cars, glass, and damp road reflections
  const envRT = createProceduralEnvironment(renderer, SUN_DIR, HORIZON_HAZE_COLOR);
  scene.environment = envRT.texture;
  scene.environmentIntensity = activePreset.envIntensity;

  // Always-widescreen landscape third-person perspective camera
  const camera = new THREE.PerspectiveCamera(
    58,
    initialStage.width / initialStage.height,
    0.2,
    1100
  );

  // Coastal sunset twilight lighting rig (cool slate sky fill vs warm peach-amber horizon sun)
  const hemiLight = new THREE.HemisphereLight(0x8899c4, 0x5c463d, 0.94);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffb57a, 2.15);
  sunLight.position.copy(SUN_DIR).multiplyScalar(92);
  sunLight.castShadow = activePreset.shadows;
  sunLight.shadow.mapSize.set(activePreset.shadowSize, activePreset.shadowSize);
  sunLight.shadow.camera.left = -activePreset.shadowRange;
  sunLight.shadow.camera.right = activePreset.shadowRange;
  sunLight.shadow.camera.top = activePreset.shadowRange;
  sunLight.shadow.camera.bottom = -activePreset.shadowRange;
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 230;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.04;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Cool twilight rim/fill bounce opposite the sunset so player & street remain readable
  const fillLight = new THREE.DirectionalLight(0x7c9dd4, 0.62);
  fillLight.position.set(-SUN_DIR.x * 55, 24, -SUN_DIR.z * 55);
  scene.add(fillLight);

  // Build modular world, player, and touch HUD
  const city = createCity(scene, world, RAPIER, SUN_DIR, HORIZON_HAZE_COLOR);
  const player = createPlayer(scene, world, RAPIER, camera, city.spawnPosition);

  let ui = null;
  const applyQuality = (tier, persist = true) => {
    if (!QUALITY_PRESETS[tier]) return;
    activeQuality = tier;
    activePreset = QUALITY_PRESETS[tier];
    if (persist) {
      try {
        window.localStorage.setItem(QUALITY_STORAGE_KEY, tier);
      } catch {
        // Ignore storage write errors
      }
    }

    const { width, height } = getLandscapeStageSize();
    renderer.setPixelRatio(getDprForPreset(activePreset));
    renderer.setSize(width, height, false);
    renderer.toneMappingExposure = activePreset.exposure;

    const sizeChanged = sunLight.shadow.mapSize.x !== activePreset.shadowSize;
    renderer.shadowMap.enabled = activePreset.shadows;
    sunLight.castShadow = activePreset.shadows;
    if (sizeChanged) {
      sunLight.shadow.mapSize.set(activePreset.shadowSize, activePreset.shadowSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    sunLight.shadow.camera.left = -activePreset.shadowRange;
    sunLight.shadow.camera.right = activePreset.shadowRange;
    sunLight.shadow.camera.top = activePreset.shadowRange;
    sunLight.shadow.camera.bottom = -activePreset.shadowRange;
    sunLight.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;

    scene.environmentIntensity = activePreset.envIntensity;
    scene.fog.near = activePreset.fogNear;
    scene.fog.far = activePreset.fogFar;

    city.setQuality(tier);
    if (ui) ui.setQuality(tier, activePreset.minimapMs);
  };

  ui = createUI(hudRoot, canvasContainer, {
    initialQuality: activeQuality,
    onRespawn: () => {
      player.respawn();
    },
    onQualityChange: (tier) => {
      applyQuality(tier, true);
    },
  });
  applyQuality(activeQuality, false);

  // Step once so ground raycasts settle before first visual frame
  world.step();
  player.fixedUpdate(FIXED_DT, { moveX: 0, moveY: 0, sprint: false, jumpPressed: false });
  player.updateVisuals(FIXED_DT, 0, 0);

  // Keep directional shadow frustum texel-snapped and biased forward along camera view direction
  const updateSunShadowFollow = (px, pz, camYaw = 0) => {
    if (!activePreset.shadows) return;
    const range = activePreset.shadowRange;
    const texelWorldSize = (range * 2) / activePreset.shadowSize;
    const biasDist = range * 0.28;
    const targetX = px - Math.sin(camYaw) * biasDist;
    const targetZ = pz - Math.cos(camYaw) * biasDist;
    const snapX = Math.floor(targetX / texelWorldSize) * texelWorldSize;
    const snapZ = Math.floor(targetZ / texelWorldSize) * texelWorldSize;
    sunLight.target.position.set(snapX, 0, snapZ);
    sunLight.position.set(
      snapX + SUN_DIR.x * 92,
      SUN_DIR.y * 92,
      snapZ + SUN_DIR.z * 92
    );
  };

  // Resize & orientation handling (always maintains landscape canvas aspect!)
  let resizeTimer = 0;
  let lastStageW = initialStage.width;
  let lastStageH = initialStage.height;
  const handleResize = () => {
    const { width, height } = getLandscapeStageSize();
    lastStageW = width;
    lastStageH = height;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(getDprForPreset(activePreset));
    renderer.setSize(width, height, false);
  };
  const syncViewportIfChanged = () => {
    const { width, height } = getLandscapeStageSize();
    if (width !== lastStageW || height !== lastStageH) {
      handleResize();
    }
  };
  const onOrientationChange = () => {
    clearTimeout(resizeTimer);
    handleResize();
    resizeTimer = window.setTimeout(handleResize, 160);
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', onOrientationChange);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleResize);
  }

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
  let elapsedSec = 0;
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
    get quality() {
      return activeQuality;
    },
    setQuality(tier) {
      applyQuality(tier, true);
    },
    get city() {
      return city.stats;
    },
    get player() {
      return player.getTelemetry();
    },
    get render() {
      return {
        quality: activeQuality,
        dpr: renderer.getPixelRatio(),
        shadowsEnabled: renderer.shadowMap.enabled,
        shadowSize: activePreset.shadowSize,
        shadowRange: activePreset.shadowRange,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      };
    },
  };

  // Render first frame & smoothly reveal viewport
  const startTel = player.getTelemetry();
  updateSunShadowFollow(startTel.x, startTel.z, startTel.camYaw);
  city.update(camera, 0, startTel);
  renderer.render(scene, camera);
  requestAnimationFrame(() => {
    loadingOverlay.classList.add('is-hidden');
  });

  const frame = (now) => {
    rafId = requestAnimationFrame(frame);
    if (isPaused || contextLost) return;
    syncViewportIfChanged();

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);
    elapsedSec += dt;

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
    updateSunShadowFollow(tel.x, tel.z, tel.camYaw);
    city.update(camera, elapsedSec, tel);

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
    ui.updateMinimap(tel, city.getTrafficSnapshot());
  };

  rafId = requestAnimationFrame(frame);

  // Clean up on pagehide/unload
  window.addEventListener(
    'beforeunload',
    () => {
      cancelAnimationFrame(rafId);
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', onOrientationChange);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleResize);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      ui.dispose();
      player.dispose();
      city.dispose();
      envRT.dispose();
      world.free();
      renderer.dispose();
    },
    { once: true }
  );
}

bootstrap().catch((err) => {
  showError(err instanceof Error ? err.message : String(err));
});
