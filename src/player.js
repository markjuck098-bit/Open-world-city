import * as THREE from 'three';

const CAPSULE_HALF_HEIGHT = 0.5;
const CAPSULE_RADIUS = 0.36;
const CAPSULE_BOTTOM_OFFSET = CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS; // 0.86 m

const WALK_SPEED = 6.2;
const SPRINT_SPEED = 11.6;
const JUMP_VELOCITY = 7.9;
const ACCEL_GROUND = 16.0;
const ACCEL_AIR = 5.5;
const TURN_SPEED = 13.0;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.13;

const PITCH_MIN = 0.08;
const PITCH_MAX = 1.02;
const DEFAULT_CAM_PITCH = 0.14;
const BASE_FOV_WIDESCREEN = 58;
const WIDESCREEN_DIST = 6.2;
const WIDESCREEN_TARGET_HEIGHT = 1.58;
const BASE_FOV_PORTRAIT = 58;
const PORTRAIT_DIST = 6.2;
const PORTRAIT_TARGET_HEIGHT = 1.58;

// Anatomical segment lengths (meters) for exact foot-to-ground contact math
const THIGH_LEN = 0.4;
const CALF_LEN = 0.39;
const ANKLE_HEIGHT = 0.095;
const HIP_OFFSET_Y = -0.015; // relative to pelvisPivot
const PELVIS_REST_Y = 0.9; // 0.90 - 0.015 - 0.40 - 0.39 - 0.095 = 0.000 m sole contact

// Locomotion tuning (cycle distance matched to movement velocity to prevent foot sliding)
const WALK_CYCLE_DIST = 2.05; // meters per full left+right gait cycle
const SPRINT_CYCLE_DIST = 3.25; // meters per full athletic stride cycle

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h = w) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

function configureTex(canvas, isColor, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  if (repeat !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// =============================================================================
// Mobile-Friendly Procedural Character Textures
// =============================================================================

function createContactShadowTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(8, 14, 24, 0.5)');
  grad.addColorStop(0.5, 'rgba(8, 14, 24, 0.24)');
  grad.addColorStop(1, 'rgba(8, 14, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return configureTex(canvas, true);
}

function createBomberFabricMaps() {
  const size = 128;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);
  const rand = mulberry32(901);

  // Dark olive-brown weathered leather jacket grain
  cCtx.fillStyle = '#3d3124';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(142,142,142)'; // ~0.56 semi-matte leather
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(28,28,28)'; // ~0.11 waxed leather sheen
  mCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 18;
    const g = cCtx.createRadialGradient(x, y, 1, x, y, r);
    const shiny = rand() > 0.5;
    g.addColorStop(0, shiny ? 'rgba(92,72,52,0.18)' : 'rgba(22,17,12,0.2)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = g;
    cCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const rg = rCtx.createRadialGradient(x, y, 1, x, y, r);
    rg.addColorStop(0, shiny ? 'rgba(94,94,94,0.65)' : 'rgba(176,176,176,0.55)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 1400; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const hi = rand() > 0.5;
    cCtx.fillStyle = hi ? 'rgba(110,88,62,0.09)' : 'rgba(18,14,10,0.11)';
    cCtx.fillRect(x, y, 2, 1);
    bCtx.fillStyle = hi ? 'rgba(164,164,164,0.45)' : 'rgba(92,92,92,0.45)';
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: configureTex(cCan, true, 2),
    roughnessMap: configureTex(rCan, false, 2),
    metalnessMap: configureTex(mCan, false, 2),
    bumpMap: configureTex(bCan, false, 2),
  };
}

function createCargoTwillMaps() {
  const size = 128;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);
  const rand = mulberry32(911);

  // Dark indigo-slate fitted denim jeans weave
  cCtx.fillStyle = '#253447';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(224,224,224)'; // ~0.88 matte denim twill
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  cCtx.strokeStyle = 'rgba(160,185,220,0.055)';
  bCtx.strokeStyle = 'rgba(155,155,155,0.45)';
  rCtx.strokeStyle = 'rgba(205,205,205,0.45)';
  cCtx.lineWidth = 1;
  rCtx.lineWidth = 1;
  bCtx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 3) {
    cCtx.beginPath();
    cCtx.moveTo(i, 0);
    cCtx.lineTo(i + size, size);
    cCtx.stroke();
    rCtx.beginPath();
    rCtx.moveTo(i, 0);
    rCtx.lineTo(i + size, size);
    rCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i + size, size);
    bCtx.stroke();
  }
  for (let i = 0; i < 1100; i++) {
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(84,108,138,0.09)' : 'rgba(14,20,30,0.12)';
    cCtx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return {
    map: configureTex(cCan, true, 2),
    roughnessMap: configureTex(rCan, false, 2),
    bumpMap: configureTex(bCan, false, 2),
  };
}

function createMetalAccentMaps(baseHex, seed) {
  const size = 128;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);
  const rand = mulberry32(seed);

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(78,78,78)'; // ~0.31 brushed metal
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(228,228,228)'; // ~0.89 metallic
  mCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const streak = rand() > 0.5;
    cCtx.fillStyle = streak ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    cCtx.fillRect(0, y, size, 1);
    rCtx.fillStyle = streak ? 'rgba(54,54,54,0.6)' : 'rgba(112,112,112,0.5)';
    rCtx.fillRect(0, y, size, 1);
    mCtx.fillStyle = streak ? 'rgba(246,246,246,0.5)' : 'rgba(196,196,196,0.5)';
    mCtx.fillRect(0, y, size, 1);
  }

  return {
    map: configureTex(cCan, true),
    roughnessMap: configureTex(rCan, false),
    metalnessMap: configureTex(mCan, false),
  };
}

function createBootLeatherMaps() {
  const size = 128;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);
  const rand = mulberry32(941);

  cCtx.fillStyle = '#18191d';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(118,118,118)';
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(34,34,34)';
  mCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 950; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const scuff = rand() > 0.6;
    cCtx.fillStyle = scuff ? 'rgba(58,58,64,0.16)' : 'rgba(8,8,10,0.22)';
    cCtx.fillRect(x, y, 2, 2);
    rCtx.fillStyle = scuff ? 'rgba(86,86,86,0.55)' : 'rgba(156,156,156,0.45)';
    rCtx.fillRect(x, y, 3, 2);
  }

  return {
    map: configureTex(cCan, true),
    roughnessMap: configureTex(rCan, false),
    metalnessMap: configureTex(mCan, false),
  };
}

function createHairTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(921);
  ctx.fillStyle = '#332419';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 460; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.strokeStyle = rand() > 0.52 ? 'rgba(92,68,48,0.42)' : 'rgba(22,15,10,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y + 6 + rand() * 8);
    ctx.stroke();
  }
  return configureTex(canvas, true);
}

function createFaceTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  ctx.fillStyle = '#d39f79';
  ctx.fillRect(0, 0, size, size);
  const rand = mulberry32(931);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(248,214,185,0.08)' : 'rgba(155,106,74,0.07)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return configureTex(canvas, true);
}

function damp(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

function lerpAngle(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

// =============================================================================
// Articulated Urban Action Protagonist Rig (Zero Joint Gaps)
// =============================================================================

function buildCharacterRig() {
  const root = new THREE.Group();
  root.name = 'PlayerCharacter';

  const disposables = [];
  const trackMat = (m) => {
    disposables.push(m);
    return m;
  };
  const geo = (g) => {
    disposables.push(g);
    return g;
  };

  const bomberMaps = createBomberFabricMaps();
  const cargoMaps = createCargoTwillMaps();
  const bronzeMaps = createMetalAccentMaps('#9c8258', 951);
  const gunmetalMaps = createMetalAccentMaps('#4e5460', 961);
  const bootMaps = createBootLeatherMaps();
  const hairTex = createHairTexture();
  const skinTex = createFaceTexture();
  disposables.push(
    bomberMaps.map,
    bomberMaps.roughnessMap,
    bomberMaps.metalnessMap,
    bomberMaps.bumpMap,
    cargoMaps.map,
    cargoMaps.roughnessMap,
    cargoMaps.bumpMap,
    ...Object.values(bronzeMaps),
    ...Object.values(gunmetalMaps),
    ...Object.values(bootMaps),
    hairTex,
    skinTex
  );

  // Outfit palette matching coastal dusk reference screenshots with full PBR maps
  const jacketMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bomberMaps.map,
      roughnessMap: bomberMaps.roughnessMap,
      metalnessMap: bomberMaps.metalnessMap,
      bumpMap: bomberMaps.bumpMap,
      bumpScale: 0.02,
      roughness: 1.0,
      metalness: 1.0,
    })
  );
  const jacketTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.72, metalness: 0.06 })); // dark leather hem/cuffs
  const bronzeZipMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bronzeMaps.map,
      roughnessMap: bronzeMaps.roughnessMap,
      metalnessMap: bronzeMaps.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    })
  ); // brushed anodized bronze zipper & buckle
  const hoodieMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x282b31, roughness: 0.9, metalness: 0.02 })); // dark charcoal hoodie fleece
  const cargoMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: cargoMaps.map,
      roughnessMap: cargoMaps.roughnessMap,
      bumpMap: cargoMaps.bumpMap,
      bumpScale: 0.018,
      roughness: 1.0,
      metalness: 0.02,
    })
  );
  const cargoSeamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a2433, roughness: 0.9, metalness: 0.02 }));
  const bootLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bootMaps.map,
      roughnessMap: bootMaps.roughnessMap,
      metalnessMap: bootMaps.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    })
  );
  const bootSoleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0e0f12, roughness: 0.78, metalness: 0.06 }));
  const eyeletMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gunmetalMaps.map,
      roughnessMap: gunmetalMaps.roughnessMap,
      metalnessMap: gunmetalMaps.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    })
  );
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.66, metalness: 0.02 }));
  const stubbleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b5240, roughness: 0.92, metalness: 0.0, transparent: true, opacity: 0.55 }));
  const hairMat = trackMat(new THREE.MeshStandardMaterial({ map: hairTex, roughness: 0.86, metalness: 0.02 }));
  const fadeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.9, metalness: 0.0 }));
  const eyeWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.28 }));
  const eyeDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161412, roughness: 0.2 }));
  const browMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b1e16, roughness: 0.9 }));
  const lipMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb47961, roughness: 0.6 }));

  const addMesh = (parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true) => {
    const m = new THREE.Mesh(geo(geometry), material);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // --- PELVIS / ROOT PIVOT (at y = 0.90 m so boots kiss y = 0.000 m exactly) ---
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = 'Pelvis';
  pelvisPivot.position.set(0, PELVIS_REST_Y, 0);
  root.add(pelvisPivot);

  const pelvisMesh = addMesh(pelvisPivot, new THREE.CylinderGeometry(0.165, 0.158, 0.17, 14), cargoMat, 0, 0.01, 0);
  pelvisMesh.scale.set(1.1, 1.0, 0.78);

  const belt = addMesh(pelvisPivot, new THREE.CylinderGeometry(0.17, 0.17, 0.046, 14), jacketTrimMat, 0, 0.088, 0);
  belt.scale.set(1.08, 1.0, 0.79);
  addMesh(pelvisPivot, new THREE.BoxGeometry(0.052, 0.042, 0.022), bronzeZipMat, 0, 0.088, 0.135);

  // --- TORSO / CHEST PIVOT ---
  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'Torso';
  torsoPivot.position.set(0, 0.08, 0);
  pelvisPivot.add(torsoPivot);

  const waistHem = addMesh(torsoPivot, new THREE.CylinderGeometry(0.178, 0.17, 0.075, 16), jacketTrimMat, 0, 0.035, 0);
  waistHem.scale.set(1.1, 1.0, 0.8);

  const midTorso = addMesh(torsoPivot, new THREE.CylinderGeometry(0.198, 0.175, 0.22, 16), jacketMat, 0, 0.15, 0);
  midTorso.scale.set(1.1, 1.0, 0.8);

  const chestPivot = new THREE.Group();
  chestPivot.name = 'Chest';
  chestPivot.position.set(0, 0.23, 0);
  torsoPivot.add(chestPivot);

  // Sculpted athletic leather jacket chest & rounded shoulder yoke
  const chestMesh = addMesh(chestPivot, new THREE.CylinderGeometry(0.215, 0.194, 0.28, 16), jacketMat, 0, 0.11, 0);
  chestMesh.scale.set(1.12, 1.0, 0.79);

  const yoke = addMesh(chestPivot, new THREE.SphereGeometry(0.195, 14, 10), jacketMat, 0, 0.22, 0);
  yoke.scale.set(1.22, 0.42, 0.78);

  // Leather jacket stand collar
  const collar = addMesh(chestPivot, new THREE.CylinderGeometry(0.104, 0.112, 0.068, 14), jacketTrimMat, 0, 0.27, 0.005);
  collar.scale.set(1.06, 1.0, 0.98);

  // Dark charcoal hoodie peeking down the open front + neck opening
  addMesh(chestPivot, new THREE.BoxGeometry(0.112, 0.41, 0.036), hoodieMat, 0, 0.065, 0.15);
  const hoodieNeck = addMesh(chestPivot, new THREE.CylinderGeometry(0.088, 0.094, 0.066, 12), hoodieMat, 0, 0.268, 0.012);
  hoodieNeck.scale.set(1.04, 1.0, 0.96);

  // Subtle dark brass zipper lapels framing the open leather jacket
  addMesh(chestPivot, new THREE.BoxGeometry(0.014, 0.44, 0.02), bronzeZipMat, -0.064, 0.055, 0.16);
  addMesh(chestPivot, new THREE.BoxGeometry(0.014, 0.44, 0.02), bronzeZipMat, 0.064, 0.055, 0.16);

  // Subtle rear vertical leather jacket panel seams & lower waist tabs (matches reference!)
  addMesh(chestPivot, new THREE.BoxGeometry(0.012, 0.42, 0.014), jacketTrimMat, -0.1, 0.05, -0.156, 0, 0, 0, false);
  addMesh(chestPivot, new THREE.BoxGeometry(0.012, 0.42, 0.014), jacketTrimMat, 0.1, 0.05, -0.156, 0, 0, 0, false);
  addMesh(chestPivot, new THREE.BoxGeometry(0.4, 0.016, 0.018), jacketTrimMat, 0, 0.18, -0.162, 0, 0, 0, false);

  // --- SCULPTED CHARCOAL HOODIE HOOD RESTING ON UPPER BACK (iconic rear silhouette!) ---
  const hoodGroup = new THREE.Group();
  hoodGroup.position.set(0, 0.235, -0.075);
  chestPivot.add(hoodGroup);
  // Folded outer cowl wrapping around the back of the jacket collar
  const hoodRing = addMesh(hoodGroup, new THREE.TorusGeometry(0.118, 0.044, 10, 18, Math.PI * 1.25), hoodieMat, 0, 0.022, 0.02, Math.PI * 0.42, 0, -Math.PI * 0.125);
  hoodRing.scale.set(1.12, 1.0, 0.92);
  // Draped triangular rear hood fold lying smoothly over upper shoulder blades
  const hoodFold = addMesh(hoodGroup, new THREE.SphereGeometry(0.128, 12, 10), hoodieMat, 0, -0.015, -0.078, 0.45, 0, 0);
  hoodFold.scale.set(1.16, 0.46, 0.96);
  const hoodTip = addMesh(hoodGroup, new THREE.SphereGeometry(0.088, 10, 8), hoodieMat, 0, -0.058, -0.105, 0.35, 0, 0);
  hoodTip.scale.set(1.05, 0.42, 0.8);

  // --- NECK & HEAD ---
  const neckPivot = new THREE.Group();
  neckPivot.name = 'Neck';
  neckPivot.position.set(0, 0.275, 0);
  chestPivot.add(neckPivot);

  addMesh(neckPivot, new THREE.CylinderGeometry(0.058, 0.068, 0.105, 12), skinMat, 0, 0.04, 0);

  const headPivot = new THREE.Group();
  headPivot.name = 'Head';
  headPivot.position.set(0, 0.088, 0.008);
  neckPivot.add(headPivot);

  const cranium = addMesh(headPivot, new THREE.SphereGeometry(0.116, 16, 14), skinMat, 0, 0.105, 0);
  cranium.scale.set(0.92, 1.07, 0.99);
  const jaw = addMesh(headPivot, new THREE.CylinderGeometry(0.095, 0.068, 0.09, 12), skinMat, 0, 0.045, 0.014);
  jaw.scale.set(0.95, 1.0, 0.95);
  // Subtle light beard/stubble shading along jaw & chin
  const stubble = addMesh(headPivot, new THREE.CylinderGeometry(0.094, 0.07, 0.058, 12), stubbleMat, 0, 0.036, 0.019, 0, 0, 0, false);
  stubble.scale.set(0.95, 1.0, 0.95);

  // Ears
  addMesh(headPivot, new THREE.SphereGeometry(0.024, 8, 8), skinMat, -0.106, 0.1, -0.008).scale.set(0.55, 1.15, 0.8);
  addMesh(headPivot, new THREE.SphereGeometry(0.024, 8, 8), skinMat, 0.106, 0.1, -0.008).scale.set(0.55, 1.15, 0.8);

  // Facial features on +Z front
  addMesh(headPivot, new THREE.BoxGeometry(0.022, 0.042, 0.03), skinMat, 0, 0.092, 0.112, -0.18, 0, 0, false);
  for (const side of [-1, 1]) {
    addMesh(headPivot, new THREE.SphereGeometry(0.015, 8, 6), eyeWhiteMat, side * 0.036, 0.112, 0.104, 0, 0, 0, false).scale.set(1.25, 0.85, 0.5);
    addMesh(headPivot, new THREE.SphereGeometry(0.0095, 8, 6), eyeDarkMat, side * 0.036, 0.112, 0.111, 0, 0, 0, false).scale.set(1.0, 1.0, 0.5);
    addMesh(headPivot, new THREE.BoxGeometry(0.036, 0.009, 0.012), browMat, side * 0.037, 0.136, 0.106, 0, 0, side * -0.06, false);
  }
  addMesh(headPivot, new THREE.BoxGeometry(0.042, 0.008, 0.012), lipMat, 0, 0.056, 0.104, 0, 0, 0, false);

  // Short dark-brown cropped hair with high clean skin-fade sides & back (matches reference!)
  const hairCrown = addMesh(headPivot, new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), hairMat, 0, 0.132, -0.004);
  hairCrown.scale.set(0.92, 1.04, 1.02);
  const hairTop = addMesh(headPivot, new THREE.BoxGeometry(0.128, 0.038, 0.16), hairMat, 0, 0.215, 0.016, 0.08, 0, 0);
  hairTop.scale.set(1.0, 1.0, 1.0);
  // Subtle clipped back/side high-fade transition band
  const hairFade = addMesh(headPivot, new THREE.SphereGeometry(0.109, 14, 10), fadeMat, 0, 0.118, -0.022);
  hairFade.scale.set(0.93, 0.78, 0.92);

  // --- ARMS (Shoulders -> Upper Arms -> Elbows -> Forearms -> Hands) ---
  const makeArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'LeftShoulder' : 'RightShoulder';
    shoulder.position.set(side * 0.232, 0.198, 0);
    chestPivot.add(shoulder);

    addMesh(shoulder, new THREE.SphereGeometry(0.072, 12, 10), jacketMat, 0, 0, 0);
    addMesh(shoulder, new THREE.CylinderGeometry(0.064, 0.054, 0.265, 12), jacketMat, 0, -0.132, 0);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'LeftElbow' : 'RightElbow';
    elbow.position.set(0, -0.265, 0);
    shoulder.add(elbow);

    addMesh(elbow, new THREE.SphereGeometry(0.053, 10, 8), jacketMat, 0, 0, 0);
    addMesh(elbow, new THREE.CylinderGeometry(0.052, 0.044, 0.195, 12), jacketMat, 0, -0.098, 0);
    addMesh(elbow, new THREE.CylinderGeometry(0.043, 0.04, 0.045, 12), jacketTrimMat, 0, -0.21, 0);

    const wrist = new THREE.Group();
    wrist.name = side < 0 ? 'LeftHand' : 'RightHand';
    wrist.position.set(0, -0.235, 0);
    elbow.add(wrist);

    addMesh(wrist, new THREE.SphereGeometry(0.032, 8, 8), skinMat, 0, -0.008, 0);
    addMesh(wrist, new THREE.BoxGeometry(0.068, 0.088, 0.042), skinMat, 0, -0.054, 0.004);
    addMesh(wrist, new THREE.BoxGeometry(0.062, 0.042, 0.036), skinMat, 0, -0.098, 0.015, 0.25, 0, 0, false);
    addMesh(wrist, new THREE.BoxGeometry(0.022, 0.044, 0.024), skinMat, side * -0.036, -0.056, 0.024, 0.22, 0, side * -0.2, false);

    return { shoulder, elbow, wrist };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // --- LEGS (Hips -> Indigo Denim Thighs -> Knees -> Calves -> Black Lace-Up Combat Boots) ---
  const makeLeg = (side) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'LeftHip' : 'RightHip';
    hip.position.set(side * 0.104, HIP_OFFSET_Y, 0);
    pelvisPivot.add(hip);

    addMesh(hip, new THREE.SphereGeometry(0.082, 12, 10), cargoMat, 0, 0, 0);
    addMesh(hip, new THREE.CylinderGeometry(0.078, 0.064, THIGH_LEN, 12), cargoMat, 0, -THIGH_LEN / 2, 0);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'LeftKnee' : 'RightKnee';
    knee.position.set(0, -THIGH_LEN, 0);
    hip.add(knee);

    addMesh(knee, new THREE.SphereGeometry(0.063, 10, 8), cargoMat, 0, 0, 0);
    addMesh(knee, new THREE.CylinderGeometry(0.062, 0.051, CALF_LEN, 12), cargoMat, 0, -CALF_LEN / 2, 0);
    addMesh(knee, new THREE.CylinderGeometry(0.056, 0.053, 0.032, 12), cargoSeamMat, 0, -CALF_LEN + 0.045, 0, 0, 0, 0, false);

    const ankle = new THREE.Group();
    ankle.name = side < 0 ? 'LeftAnkle' : 'RightAnkle';
    ankle.position.set(0, -CALF_LEN, 0);
    knee.add(ankle);

    // Tall lace-up black combat boot shaft wrapping ankle cleanly
    addMesh(ankle, new THREE.CylinderGeometry(0.054, 0.052, 0.11, 12), bootLeatherMat, 0, 0.012, -0.004);
    addMesh(ankle, new THREE.SphereGeometry(0.05, 8, 8), bootLeatherMat, 0, -0.008, 0, 0, 0, 0, false);
    // Chunky treaded black rubber outsole (sole bottom EXACTLY at y = -ANKLE_HEIGHT)
    addMesh(ankle, new THREE.BoxGeometry(0.114, 0.028, 0.268), bootSoleMat, 0, -ANKLE_HEIGHT + 0.014, 0.045);
    // Heel lug notch
    addMesh(ankle, new THREE.BoxGeometry(0.112, 0.02, 0.095), bootLeatherMat, 0, -ANKLE_HEIGHT + 0.036, -0.048);
    // Boot leather upper & rounded toe box
    addMesh(ankle, new THREE.BoxGeometry(0.1, 0.056, 0.215), bootLeatherMat, 0, -ANKLE_HEIGHT + 0.056, 0.032);
    addMesh(ankle, new THREE.SphereGeometry(0.052, 10, 8), bootLeatherMat, 0, -ANKLE_HEIGHT + 0.046, 0.145).scale.set(0.96, 0.62, 0.8);
    // Subtle metallic lace eyelets up front vamp
    addMesh(ankle, new THREE.BoxGeometry(0.048, 0.072, 0.018), eyeletMat, 0, -ANKLE_HEIGHT + 0.092, 0.048, 0.15, 0, 0, false);

    return { hip, knee, ankle };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  return {
    root,
    pelvisPivot,
    torsoPivot,
    chestPivot,
    neckPivot,
    headPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    disposables,
  };
}

// =============================================================================
// Pose Math Helper (Zero-allocation flat joint state for smooth blending)
// =============================================================================

function createPose() {
  return {
    pelvisY: PELVIS_REST_Y,
    pelvisX: 0,
    pelvisRotX: 0,
    pelvisRotY: 0,
    pelvisRotZ: 0,
    torsoRotX: 0,
    torsoRotY: 0,
    torsoRotZ: 0,
    chestRotX: 0,
    chestRotY: 0,
    chestScaleY: 1,
    neckRotX: 0,
    headRotX: 0,
    headRotY: 0,
    lShX: 0, lShZ: -0.13, lElX: -0.18, lWrX: 0,
    rShX: 0, rShZ: 0.13, rElX: -0.18, rWrX: 0,
    lHipX: 0, lHipZ: -0.02, lKneeX: 0.02, lAnkX: 0,
    rHipX: 0, rHipZ: 0.02, rKneeX: 0.02, rAnkX: 0,
  };
}

function addWeightedPose(out, pose, w) {
  if (w <= 0.0001) return;
  for (const key in out) {
    out[key] += pose[key] * w;
  }
}

function clearPose(out) {
  for (const key in out) {
    out[key] = 0;
  }
}

// Compute pelvis drop when both feet need to stay planted during crouch/dip
function crouchDrop(hipAngle) {
  return (THIGH_LEN + CALF_LEN) * (1 - Math.cos(hipAngle));
}

export function createPlayer(scene, world, RAPIER, camera, spawnPosition) {
  const rig = buildCharacterRig();
  scene.add(rig.root);

  // Soft contact shadow decal locked beneath feet on roads, sidewalks, and park grass
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.35, 1.35);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const blobShadow = new THREE.Mesh(shadowGeo, shadowMat);
  blobShadow.renderOrder = 2;
  blobShadow.position.set(spawnPosition.x, 0.036, spawnPosition.z);
  scene.add(blobShadow);

  // Dynamic physics capsule rigid body (unchanged mechanics/colliders)
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(spawnPosition.x, spawnPosition.y, spawnPosition.z)
    .lockRotations()
    .setLinearDamping(0.25)
    .setCanSleep(false);
  const rigidBody = world.createRigidBody(bodyDesc);

  const colliderDesc = RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS)
    .setFriction(0.0)
    .setRestitution(0.0)
    .setDensity(1.0);
  const collider = world.createCollider(colliderDesc, rigidBody);

  // Camera & physics state
  let facingYaw = Math.PI; // facing -Z down the central boulevard
  let camYaw = 0;
  let camPitch = DEFAULT_CAM_PITCH;
  let currentFov = camera.fov;

  let isGrounded = false;
  let wasGrounded = false;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let horizontalSpeed = 0;
  let isSprinting = false;

  // Locomotion state machine & smooth blend weights
  let locoState = 'idle';
  let stridePhase = 0; // synced to actual movement velocity to eliminate foot sliding
  let idleTime = 0;
  let takeoffTimer = 0;
  let landTimer = 0;
  let landStrength = 0;
  let shadowPulse = 0;
  let camLandDip = 0;

  let wIdle = 1;
  let wWalk = 0;
  let wSprint = 0;
  let wAir = 0;
  let wTakeoff = 0;
  let wLand = 0;

  // Reusable pose buffers (zero GC pressure inside 60 FPS mobile loop)
  const poseIdle = createPose();
  const poseWalk = createPose();
  const poseSprint = createPose();
  const poseAir = createPose();
  const poseTakeoff = createPose();
  const poseLand = createPose();
  const targetPose = createPose();
  const currentPose = createPose();

  const currentCamPos = new THREE.Vector3();
  const currentLookTarget = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredLookTarget = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const rayOrigin = { x: 0, y: 0, z: 0 };
  const rayDir = { x: 0, y: -1, z: 0 };
  const camRayDir = { x: 0, y: 0, z: 1 };

  const computeBaseCameraParams = () => {
    const isPortrait = camera.aspect < 1.0;
    return isPortrait
      ? {
          fov: BASE_FOV_PORTRAIT,
          distance: PORTRAIT_DIST,
          targetHeight: PORTRAIT_TARGET_HEIGHT,
        }
      : {
          fov: BASE_FOV_WIDESCREEN,
          distance: WIDESCREEN_DIST,
          targetHeight: WIDESCREEN_TARGET_HEIGHT,
        };
  };

  const snapCameraBehind = () => {
    const { fov, distance, targetHeight } = computeBaseCameraParams();
    desiredLookTarget.set(spawnPosition.x, spawnPosition.y - CAPSULE_BOTTOM_OFFSET + targetHeight, spawnPosition.z);
    const cosP = Math.cos(camPitch);
    desiredCamPos.set(
      desiredLookTarget.x + Math.sin(camYaw) * cosP * distance,
      desiredLookTarget.y + Math.sin(camPitch) * distance,
      desiredLookTarget.z + Math.cos(camYaw) * cosP * distance
    );
    currentLookTarget.copy(desiredLookTarget);
    currentCamPos.copy(desiredCamPos);
    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookTarget);
    currentFov = fov;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };

  snapCameraBehind();

  const respawn = () => {
    rigidBody.setTranslation({ x: spawnPosition.x, y: spawnPosition.y, z: spawnPosition.z }, true);
    rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    facingYaw = Math.PI;
    camYaw = 0;
    camPitch = DEFAULT_CAM_PITCH;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    takeoffTimer = 0;
    landTimer = 0;
    landStrength = 0;
    shadowPulse = 0;
    camLandDip = 0;
    stridePhase = 0;
    locoState = 'idle';
    wIdle = 1;
    wWalk = 0;
    wSprint = 0;
    wAir = 0;
    wTakeoff = 0;
    wLand = 0;
    snapCameraBehind();
  };

  const fixedUpdate = (dt, input) => {
    const pos = rigidBody.translation();
    const vel = rigidBody.linvel();

    // Ground probe slightly above bottom cap
    rayOrigin.x = pos.x;
    rayOrigin.y = pos.y - CAPSULE_HALF_HEIGHT + 0.08;
    rayOrigin.z = pos.z;
    const groundRay = new RAPIER.Ray(rayOrigin, rayDir);
    const maxGroundDist = CAPSULE_RADIUS + 0.22;
    const hit = world.castRay(groundRay, maxGroundDist, true, undefined, undefined, collider, rigidBody);

    wasGrounded = isGrounded;
    isGrounded = hit !== null && hit.timeOfImpact <= CAPSULE_RADIUS + 0.16 && vel.y <= 3.5;

    if (isGrounded) {
      coyoteTimer = COYOTE_TIME;
      if (!wasGrounded && vel.y < -2.0) {
        const impact = Math.min(1, Math.abs(vel.y) / 11.5);
        landTimer = 0.24;
        landStrength = 0.45 + impact * 0.55;
        shadowPulse = 0.22 * impact;
        camLandDip = 0.11 * impact;
      }
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      jumpBufferTimer = JUMP_BUFFER_TIME;
    } else {
      jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);
    }

    // Lock contact shadow directly beneath feet across roads, sidewalks & grass
    const shadowRay = new RAPIER.Ray({ x: pos.x, y: pos.y, z: pos.z }, rayDir);
    const shadowHit = world.castRay(shadowRay, 18.0, true, undefined, undefined, collider, rigidBody);
    if (shadowHit) {
      const groundY = pos.y - shadowHit.timeOfImpact;
      const heightAbove = Math.max(0, pos.y - CAPSULE_BOTTOM_OFFSET - groundY);
      blobShadow.position.set(pos.x, groundY + 0.036, pos.z);
      const baseScale = Math.max(0.45, 1.0 - heightAbove * 0.075);
      const squashScale = baseScale + shadowPulse;
      blobShadow.scale.set(squashScale, 1, squashScale);
      shadowMat.opacity = Math.max(0.18, 0.88 - heightAbove * 0.11);
    }

    // Camera-relative XZ movement vectors
    const sinY = Math.sin(camYaw);
    const cosY = Math.cos(camYaw);
    const forwardX = -sinY;
    const forwardZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let targetDirX = rightX * input.moveX + forwardX * input.moveY;
    let targetDirZ = rightZ * input.moveX + forwardZ * input.moveY;
    const mag = Math.hypot(targetDirX, targetDirZ);
    const clampedMag = Math.min(1, mag);
    if (mag > 0.0001) {
      targetDirX /= mag;
      targetDirZ /= mag;
    }

    isSprinting = input.sprint && clampedMag > 0.15;
    const maxSpeed = isSprinting ? SPRINT_SPEED : WALK_SPEED;
    const targetVx = targetDirX * maxSpeed * clampedMag;
    const targetVz = targetDirZ * maxSpeed * clampedMag;

    const accel = isGrounded ? ACCEL_GROUND : ACCEL_AIR;
    const blend = 1 - Math.exp(-accel * dt);
    const newVx = vel.x + (targetVx - vel.x) * blend;
    const newVz = vel.z + (targetVz - vel.z) * blend;
    let newVy = vel.y;

    if (jumpBufferTimer > 0 && coyoteTimer > 0) {
      newVy = JUMP_VELOCITY;
      jumpBufferTimer = 0;
      coyoteTimer = 0;
      isGrounded = false;
      takeoffTimer = 0.16;
      landTimer = 0;
      shadowPulse = -0.1;
    }

    rigidBody.setLinvel({ x: newVx, y: newVy, z: newVz }, true);

    if (clampedMag > 0.08) {
      const targetYaw = Math.atan2(targetDirX, targetDirZ);
      facingYaw = lerpAngle(facingYaw, targetYaw, 1 - Math.exp(-TURN_SPEED * dt));
    }

    horizontalSpeed = Math.hypot(newVx, newVz);
    moveDir.set(newVx, newVy, newVz);

    if (pos.y < -15) {
      respawn();
    }
  };

  // Evaluate pose states smoothly every render frame
  const computeTargetPose = (dt) => {
    idleTime += dt;
    takeoffTimer = Math.max(0, takeoffTimer - dt);
    landTimer = Math.max(0, landTimer - dt);
    shadowPulse = damp(shadowPulse, 0, 10, dt);
    camLandDip = damp(camLandDip, 0, 9.5, dt);

    // State classification & smooth continuous weight blending
    const walkFactor = THREE.MathUtils.clamp((horizontalSpeed - 0.18) / (WALK_SPEED * 0.65), 0, 1);
    const sprintBlend = THREE.MathUtils.clamp((horizontalSpeed - WALK_SPEED * 0.92) / (SPRINT_SPEED - WALK_SPEED * 0.92), 0, 1);

    let tIdle = 0;
    let tWalk = 0;
    let tSprint = 0;
    let tAir = 0;

    if (!isGrounded) {
      tAir = 1;
      locoState = takeoffTimer > 0 ? 'takeoff' : 'airborne';
    } else if (horizontalSpeed > 0.22) {
      tSprint = isSprinting ? Math.max(sprintBlend, walkFactor * 0.85) : sprintBlend * 0.4;
      tWalk = Math.max(0, walkFactor - tSprint * 0.9);
      tIdle = Math.max(0, 1 - (tWalk + tSprint));
      locoState = tSprint > 0.45 ? 'sprint' : 'walk';
    } else {
      tIdle = 1;
      locoState = landTimer > 0 ? 'land' : 'idle';
    }

    const tTakeoff = takeoffTimer > 0 ? THREE.MathUtils.clamp(takeoffTimer / 0.16, 0, 1) : 0;
    const tLand = landTimer > 0 ? Math.sin((landTimer / 0.24) * Math.PI) * landStrength : 0;

    wIdle = damp(wIdle, tIdle, 10, dt);
    wWalk = damp(wWalk, tWalk, 11, dt);
    wSprint = damp(wSprint, tSprint, 10.5, dt);
    wAir = damp(wAir, tAir, 12, dt);
    wTakeoff = damp(wTakeoff, tTakeoff, 24, dt);
    wLand = damp(wLand, tLand, 20, dt);

    // Advance stride phase strictly proportional to real horizontal velocity (0.0 m/s freezes phase!)
    if (isGrounded && horizontalSpeed > 0.12) {
      const cycleDist = THREE.MathUtils.lerp(WALK_CYCLE_DIST, SPRINT_CYCLE_DIST, tSprint);
      stridePhase += (dt * horizontalSpeed * Math.PI * 2) / cycleDist;
    }

    // --- 1. IDLE POSE (breathing chest rise, micro weight shift, relaxed arms, occasional look-around) ---
    const breath = Math.sin(idleTime * 1.9);
    const weightShift = Math.sin(idleTime * 0.75) * 0.016;
    // Occasional gentle head glance left/right every ~6.5 seconds
    const lookCycle = idleTime % 6.8;
    let lookYaw = 0;
    if (lookCycle > 1.8 && lookCycle < 3.6) {
      lookYaw = Math.sin(((lookCycle - 1.8) / 1.8) * Math.PI) * 0.26;
    } else if (lookCycle > 4.4 && lookCycle < 5.9) {
      lookYaw = -Math.sin(((lookCycle - 4.4) / 1.5) * Math.PI) * 0.19;
    }

    poseIdle.pelvisY = PELVIS_REST_Y - Math.abs(weightShift) * 0.18 + breath * 0.004;
    poseIdle.pelvisX = weightShift;
    poseIdle.pelvisRotX = 0;
    poseIdle.pelvisRotY = weightShift * 1.6;
    poseIdle.pelvisRotZ = -weightShift * 2.1;
    poseIdle.torsoRotX = 0.02 + breath * 0.012;
    poseIdle.torsoRotY = -weightShift * 1.1;
    poseIdle.torsoRotZ = weightShift * 1.5;
    poseIdle.chestRotX = breath * 0.022;
    poseIdle.chestRotY = lookYaw * 0.12;
    poseIdle.chestScaleY = 1 + breath * 0.016;
    poseIdle.neckRotX = -breath * 0.01;
    poseIdle.headRotX = Math.sin(idleTime * 0.9) * 0.025;
    poseIdle.headRotY = lookYaw;

    poseIdle.lShX = breath * 0.03;
    poseIdle.lShZ = -0.15 - breath * 0.016;
    poseIdle.lElX = -0.18 - breath * 0.025;
    poseIdle.lWrX = 0.04;
    poseIdle.rShX = -breath * 0.025;
    poseIdle.rShZ = 0.15 + breath * 0.016;
    poseIdle.rElX = -0.16 - breath * 0.02;
    poseIdle.rWrX = 0.04;

    poseIdle.lHipX = -0.02;
    poseIdle.lHipZ = -0.035 + weightShift * 0.9;
    poseIdle.lKneeX = 0.04;
    poseIdle.lAnkX = -0.02;
    poseIdle.rHipX = 0.015;
    poseIdle.rHipZ = 0.035 + weightShift * 0.9;
    poseIdle.rKneeX = 0.025;
    poseIdle.rAnkX = -0.02;

    // --- 2. WALK POSE (natural heel-to-toe stride, counter-swing arms, pelvis bob, torso twist) ---
    const sW = Math.sin(stridePhase);
    const cW = Math.cos(stridePhase);
    const wAmp = THREE.MathUtils.clamp(horizontalSpeed / (WALK_SPEED * 0.72), 0.25, 1.0);
    // Heel-to-toe ankle curve: negative = heel-strike dorsiflex, positive = push-off toe-off
    const lWalkAnk = sW > 0 ? -0.16 * sW : 0.34 * -sW;
    const rWalkAnk = sW < 0 ? -0.16 * -sW : 0.34 * sW;
    const lWalkKnee = Math.max(0.04, -sW * 0.42 + (cW < 0 ? -cW * 0.36 : 0.06));
    const rWalkKnee = Math.max(0.04, sW * 0.42 + (cW > 0 ? cW * 0.36 : 0.06));
    const walkBob = -0.024 + Math.abs(cW) * 0.038 * wAmp;

    poseWalk.pelvisY = PELVIS_REST_Y + walkBob;
    poseWalk.pelvisX = sW * 0.022 * wAmp;
    poseWalk.pelvisRotX = 0.02;
    poseWalk.pelvisRotY = -sW * 0.095 * wAmp; // left hip swings forward when sW > 0
    poseWalk.pelvisRotZ = -sW * 0.045 * wAmp;
    poseWalk.torsoRotX = 0.075 * wAmp;
    poseWalk.torsoRotY = sW * 0.1 * wAmp; // right shoulder counter-twists forward
    poseWalk.torsoRotZ = sW * 0.03 * wAmp;
    poseWalk.chestRotX = 0.025 * wAmp;
    poseWalk.chestRotY = sW * 0.065 * wAmp;
    poseWalk.chestScaleY = 1;
    poseWalk.neckRotX = -0.04 * wAmp;
    poseWalk.headRotX = -0.04 * wAmp;
    poseWalk.headRotY = -sW * 0.025 * wAmp;

    // Counter-swinging arms (negative shX = forward, positive = back)
    poseWalk.lShX = sW * 0.52 * wAmp;
    poseWalk.lShZ = -0.14;
    poseWalk.lElX = -0.26 - Math.max(0, -sW) * 0.28 * wAmp;
    poseWalk.lWrX = 0.06;
    poseWalk.rShX = -sW * 0.52 * wAmp;
    poseWalk.rShZ = 0.14;
    poseWalk.rElX = -0.26 - Math.max(0, sW) * 0.28 * wAmp;
    poseWalk.rWrX = 0.06;

    // Remember: negative hip.x lifts leg forward (+Z)!
    poseWalk.lHipX = -sW * 0.54 * wAmp;
    poseWalk.lHipZ = -0.02;
    poseWalk.lKneeX = lWalkKnee * wAmp;
    poseWalk.lAnkX = lWalkAnk * wAmp;
    poseWalk.rHipX = sW * 0.54 * wAmp;
    poseWalk.rHipZ = 0.02;
    poseWalk.rKneeX = rWalkKnee * wAmp;
    poseWalk.rAnkX = rWalkAnk * wAmp;

    // --- 3. SPRINT / RUN POSE (~15 deg forward lean, high knee drive, tight pumping elbows, hip motion) ---
    const sR = Math.sin(stridePhase);
    const cR = Math.cos(stridePhase);
    const lSprintLift = Math.max(0, sR);
    const rSprintLift = Math.max(0, -sR);
    const runBounce = -0.035 + Math.abs(cR) * 0.095; // crisp vertical run drive

    poseSprint.pelvisY = PELVIS_REST_Y + runBounce;
    poseSprint.pelvisX = sR * 0.03;
    poseSprint.pelvisRotX = 0.09;
    poseSprint.pelvisRotY = -sR * 0.14;
    poseSprint.pelvisRotZ = -sR * 0.065;
    poseSprint.torsoRotX = 0.17; // combined with pelvis 0.09 = ~15° forward lean!
    poseSprint.torsoRotY = sR * 0.16;
    poseSprint.torsoRotZ = sR * 0.045;
    poseSprint.chestRotX = 0.04;
    poseSprint.chestRotY = sR * 0.1;
    poseSprint.chestScaleY = 1.01;
    poseSprint.neckRotX = -0.11;
    poseSprint.headRotX = -0.14; // keep eyes tracking down the street!
    poseSprint.headRotY = -sR * 0.04;

    poseSprint.lShX = sR * 0.96 - 0.18;
    poseSprint.lShZ = -0.16;
    poseSprint.lElX = -1.25 - rSprintLift * 0.28; // tight athletic elbow pump (~72–88°)
    poseSprint.lWrX = 0.1;
    poseSprint.rShX = -sR * 0.96 - 0.18;
    poseSprint.rShZ = 0.16;
    poseSprint.rElX = -1.25 - lSprintLift * 0.28;
    poseSprint.rWrX = 0.1;

    poseSprint.lHipX = -sR * 0.88 - 0.12;
    poseSprint.lHipZ = -0.02;
    poseSprint.lKneeX = 0.26 + Math.max(0, -sR) * 0.82 + lSprintLift * 0.42;
    poseSprint.lAnkX = sR > 0 ? -0.18 * sR : 0.5 * -sR;
    poseSprint.rHipX = sR * 0.88 - 0.12;
    poseSprint.rHipZ = 0.02;
    poseSprint.rKneeX = 0.26 + Math.max(0, sR) * 0.82 + rSprintLift * 0.42;
    poseSprint.rAnkX = sR < 0 ? -0.18 * -sR : 0.5 * sR;

    // --- 4. AIRBORNE / APEX POSE (continuous blend by vertical velocity) ---
    const airT = THREE.MathUtils.clamp((moveDir.y + 4.5) / 10.5, 0, 1); // 0 falling .. 0.43 apex .. 1 rising
    poseAir.pelvisY = PELVIS_REST_Y + 0.04 * airT;
    poseAir.pelvisX = 0;
    poseAir.pelvisRotX = THREE.MathUtils.lerp(0.06, -0.05, airT);
    poseAir.pelvisRotY = 0;
    poseAir.pelvisRotZ = 0;
    poseAir.torsoRotX = THREE.MathUtils.lerp(0.18, 0.08, airT);
    poseAir.torsoRotY = 0;
    poseAir.torsoRotZ = 0;
    poseAir.chestRotX = THREE.MathUtils.lerp(0.08, -0.04, airT);
    poseAir.chestRotY = 0;
    poseAir.chestScaleY = 1 + airT * 0.02;
    poseAir.neckRotX = -0.06;
    poseAir.headRotX = THREE.MathUtils.lerp(0.08, -0.1, airT);
    poseAir.headRotY = 0;

    poseAir.lShX = THREE.MathUtils.lerp(-0.48, -1.18, airT);
    poseAir.lShZ = THREE.MathUtils.lerp(-0.42, -0.26, airT);
    poseAir.lElX = THREE.MathUtils.lerp(-0.55, -0.68, airT);
    poseAir.lWrX = 0;
    poseAir.rShX = THREE.MathUtils.lerp(-0.38, -0.95, airT);
    poseAir.rShZ = THREE.MathUtils.lerp(0.42, 0.26, airT);
    poseAir.rElX = THREE.MathUtils.lerp(-0.55, -0.62, airT);
    poseAir.rWrX = 0;

    poseAir.lHipX = THREE.MathUtils.lerp(-0.28, -0.82, airT);
    poseAir.lHipZ = -0.05;
    poseAir.lKneeX = THREE.MathUtils.lerp(0.32, 0.94, airT);
    poseAir.lAnkX = THREE.MathUtils.lerp(0.28, 0.34, airT);
    poseAir.rHipX = THREE.MathUtils.lerp(0.08, 0.34, airT);
    poseAir.rHipZ = 0.05;
    poseAir.rKneeX = THREE.MathUtils.lerp(0.24, 0.42, airT);
    poseAir.rAnkX = THREE.MathUtils.lerp(0.2, 0.46, airT);

    // --- 5. TAKEOFF ANTICIPATION / SPRING ---
    const dipPhase = THREE.MathUtils.clamp((takeoffTimer - 0.09) / 0.07, 0, 1); // first ~0.07s coil dip
    const takeHip = 0.4 * dipPhase;
    poseTakeoff.pelvisY = PELVIS_REST_Y - crouchDrop(takeHip) + (1 - dipPhase) * 0.05;
    poseTakeoff.torsoRotX = THREE.MathUtils.lerp(0.05, 0.24, dipPhase);
    poseTakeoff.chestRotX = THREE.MathUtils.lerp(-0.08, 0.1, dipPhase);
    poseTakeoff.chestScaleY = THREE.MathUtils.lerp(1.05, 0.94, dipPhase);
    poseTakeoff.headRotX = -0.14 * dipPhase;
    poseTakeoff.lShX = THREE.MathUtils.lerp(-1.25, 0.35, dipPhase);
    poseTakeoff.rShX = THREE.MathUtils.lerp(-1.2, 0.35, dipPhase);
    poseTakeoff.lShZ = -0.22;
    poseTakeoff.rShZ = 0.22;
    poseTakeoff.lElX = -0.58;
    poseTakeoff.rElX = -0.58;
    poseTakeoff.lHipX = -takeHip;
    poseTakeoff.rHipX = -takeHip;
    poseTakeoff.lKneeX = takeHip * 2;
    poseTakeoff.rKneeX = takeHip * 2;
    poseTakeoff.lAnkX = -takeHip;
    poseTakeoff.rAnkX = -takeHip;

    // --- 6. LANDING CUSHION SQUAT (exact ground-locked feet via crouchDrop!) ---
    const landHip = 0.56 * landStrength;
    poseLand.pelvisY = PELVIS_REST_Y - crouchDrop(landHip);
    poseLand.torsoRotX = 0.22 * landStrength;
    poseLand.chestRotX = 0.08 * landStrength;
    poseLand.chestScaleY = 1 - 0.04 * landStrength;
    poseLand.headRotX = -0.16 * landStrength;
    poseLand.lShX = -0.35;
    poseLand.rShX = -0.35;
    poseLand.lShZ = -0.38;
    poseLand.rShZ = 0.38;
    poseLand.lElX = -0.68;
    poseLand.rElX = -0.68;
    poseLand.lHipX = -landHip;
    poseLand.rHipX = -landHip;
    poseLand.lHipZ = -0.06;
    poseLand.rHipZ = 0.06;
    poseLand.lKneeX = landHip * 2;
    poseLand.rKneeX = landHip * 2;
    poseLand.lAnkX = -landHip;
    poseLand.rAnkX = -landHip;

    // Normalized weighted blend of base locomotion states
    const baseSum = Math.max(0.0001, wIdle + wWalk + wSprint + wAir);
    clearPose(targetPose);
    addWeightedPose(targetPose, poseIdle, wIdle / baseSum);
    addWeightedPose(targetPose, poseWalk, wWalk / baseSum);
    addWeightedPose(targetPose, poseSprint, wSprint / baseSum);
    addWeightedPose(targetPose, poseAir, wAir / baseSum);

    // Layer additive takeoff & landing overlays smoothly
    if (wTakeoff > 0.01) {
      const k = Math.min(0.85, wTakeoff);
      for (const key in targetPose) {
        targetPose[key] = THREE.MathUtils.lerp(targetPose[key], poseTakeoff[key], k);
      }
    }
    if (wLand > 0.01) {
      const k = Math.min(0.88, wLand);
      for (const key in targetPose) {
        targetPose[key] = THREE.MathUtils.lerp(targetPose[key], poseLand[key], k);
      }
    }

    // Smooth joint interpolation (zero instant snapping!)
    const jointRate = isGrounded ? 18 : 13;
    for (const key in currentPose) {
      currentPose[key] = damp(currentPose[key], targetPose[key], jointRate, dt);
    }

    // Apply pose to articulated rig pivots
    const p = currentPose;
    rig.pelvisPivot.position.set(p.pelvisX, p.pelvisY, 0);
    rig.pelvisPivot.rotation.set(p.pelvisRotX, p.pelvisRotY, p.pelvisRotZ);

    rig.torsoPivot.rotation.set(p.torsoRotX, p.torsoRotY, p.torsoRotZ);
    rig.chestPivot.rotation.set(p.chestRotX, p.chestRotY, 0);
    rig.chestPivot.scale.set(1 + (1 - p.chestScaleY) * 0.35, p.chestScaleY, 1 + (1 - p.chestScaleY) * 0.35);

    rig.neckPivot.rotation.x = p.neckRotX;
    rig.headPivot.rotation.set(p.headRotX, p.headRotY, 0);

    rig.leftArm.shoulder.rotation.set(p.lShX, 0, p.lShZ);
    rig.leftArm.elbow.rotation.x = p.lElX;
    rig.leftArm.wrist.rotation.x = p.lWrX;

    rig.rightArm.shoulder.rotation.set(p.rShX, 0, p.rShZ);
    rig.rightArm.elbow.rotation.x = p.rElX;
    rig.rightArm.wrist.rotation.x = p.rWrX;

    rig.leftLeg.hip.rotation.set(p.lHipX, 0, p.lHipZ);
    rig.leftLeg.knee.rotation.x = p.lKneeX;
    rig.leftLeg.ankle.rotation.x = p.lAnkX;

    rig.rightLeg.hip.rotation.set(p.rHipX, 0, p.rHipZ);
    rig.rightLeg.knee.rotation.x = p.rKneeX;
    rig.rightLeg.ankle.rotation.x = p.rAnkX;
  };

  const updateVisuals = (dt, lookDeltaX, lookDeltaY) => {
    const pos = rigidBody.translation();

    // Update rig root directly from dynamic physics capsule
    rig.root.position.set(pos.x, pos.y - CAPSULE_BOTTOM_OFFSET, pos.z);
    rig.root.rotation.y = facingYaw;

    computeTargetPose(dt);

    // Apply look drag deltas
    camYaw -= lookDeltaX;
    camPitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, camPitch + lookDeltaY));

    // Smooth third-person orbit camera with portrait/landscape adaptation & wall collision
    const { fov, distance, targetHeight } = computeBaseCameraParams();
    desiredLookTarget.set(pos.x, pos.y - CAPSULE_BOTTOM_OFFSET + targetHeight - camLandDip, pos.z);

    const cosP = Math.cos(camPitch);
    const offsetX = Math.sin(camYaw) * cosP;
    const offsetY = Math.sin(camPitch);
    const offsetZ = Math.cos(camYaw) * cosP;

    camRayDir.x = offsetX;
    camRayDir.y = offsetY;
    camRayDir.z = offsetZ;
    const camRay = new RAPIER.Ray(
      { x: desiredLookTarget.x, y: desiredLookTarget.y, z: desiredLookTarget.z },
      camRayDir
    );
    const camHit = world.castRay(camRay, distance, true, undefined, undefined, collider, rigidBody);
    const safeDist = camHit ? Math.max(1.35, camHit.timeOfImpact - 0.35) : distance;

    desiredCamPos.set(
      desiredLookTarget.x + offsetX * safeDist,
      Math.max(0.65, desiredLookTarget.y + offsetY * safeDist),
      desiredLookTarget.z + offsetZ * safeDist
    );

    const followAlpha = 1 - Math.exp(-11.5 * dt);
    const lookAlpha = 1 - Math.exp(-15.0 * dt);
    currentCamPos.lerp(desiredCamPos, followAlpha);
    currentLookTarget.lerp(desiredLookTarget, lookAlpha);

    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookTarget);

    // Dynamic sprint FOV boost
    const targetFov = fov + (isSprinting ? 5.5 : 0);
    if (Math.abs(targetFov - currentFov) > 0.05) {
      currentFov += (targetFov - currentFov) * (1 - Math.exp(-7.5 * dt));
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }
  };

  const getTelemetry = () => {
    const pos = rigidBody.translation();
    const fwdX = -Math.sin(camYaw);
    const fwdZ = -Math.cos(camYaw);
    const deg = ((Math.atan2(fwdX, -fwdZ) * 180) / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const heading = dirs[Math.round(deg / 45) % 8];

    return {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      speed: horizontalSpeed,
      grounded: isGrounded,
      sprinting: isSprinting,
      state: locoState,
      camYaw,
      camPitch,
      heading,
    };
  };

  return {
    mesh: rig.root,
    fixedUpdate,
    updateVisuals,
    respawn,
    getTelemetry,
    dispose() {
      scene.remove(rig.root);
      scene.remove(blobShadow);
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      for (const item of rig.disposables) {
        item.dispose();
      }
    },
  };
}
