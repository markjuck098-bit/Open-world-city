import * as THREE from 'three';

const BLOCKS = 8;
const ROAD_WIDTH = 12;
const SIDEWALK_WIDTH = 3;
const PLOT_SIZE = 24;
const BLOCK_TOTAL = PLOT_SIZE + SIDEWALK_WIDTH * 2; // 30 m
const CELL_PITCH = BLOCK_TOTAL + ROAD_WIDTH; // 42 m
const CITY_SPAN = BLOCKS * CELL_PITCH + ROAD_WIDTH; // 348 m
const HALF_SPAN = CITY_SPAN / 2; // 174 m
const SIDEWALK_HEIGHT = 0.1;

// Park block coordinates (bx, bz) creating open sunlit landmarks across the grid
const PARK_BLOCKS = new Set(['2,2', '5,5', '1,6', '6,1']);

// Vibrant sunlit coastal city palette (multiplied with neutral concrete/glass facade texture)
const BUILDING_PALETTE = [
  0xef6f6c, // coral
  0x4ea8de, // sky cerulean
  0xf3c969, // warm sand
  0x52c4b0, // seafoam mint
  0xe07a5f, // terracotta
  0xefe6d5, // cream limestone
  0x38a3a5, // ocean teal
  0xf4a28c, // blush peach
  0x4d7ea8, // coastal slate blue
  0xf6aa60, // sunlit apricot
  0x84a98c, // sage green
  0x6c91c2, // periwinkle
  0xe8d5b5, // travertine
  0x64b5f6, // harbor blue
];

const ROOF_COLORS = [0x6b7685, 0x7b8594, 0x8f98a6, 0x5c6675, 0x9aa3b0];
const TREE_COLORS = [0x3ea355, 0x4db863, 0x2f8e48, 0x62bd58, 0x3b9d68];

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

function createAsphaltMaps(repeatCount) {
  const size = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // Base warm-lit weathered asphalt
  cCtx.fillStyle = '#565d68';
  cCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(228, 228, 228)'; // ~0.89 matte asphalt base
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(101);

  // Broad subtle weathering patches (lighter dust & darker oil/wear blotches)
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 28 + rand() * 88;
    const isDark = rand() > 0.45;
    // Wrap drawing around edges for seamless tiling
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        const cGrad = cCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
        cGrad.addColorStop(0, isDark ? 'rgba(42, 46, 52, 0.16)' : 'rgba(132, 136, 140, 0.12)');
        cGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        cCtx.fillStyle = cGrad;
        cCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);

        const rGrad = rCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
        rGrad.addColorStop(0, isDark ? 'rgba(164, 164, 164, 0.45)' : 'rgba(246, 246, 246, 0.35)');
        rGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        rCtx.fillStyle = rGrad;
        rCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
    }
  }

  // Fine asphalt tar-seam streaks
  cCtx.strokeStyle = 'rgba(34, 38, 44, 0.18)';
  rCtx.strokeStyle = 'rgba(155, 155, 155, 0.35)';
  bCtx.strokeStyle = 'rgba(92, 92, 92, 0.4)';
  for (let s = 0; s < 5; s++) {
    const sx = rand() * size;
    cCtx.lineWidth = 1.5;
    rCtx.lineWidth = 2.0;
    bCtx.lineWidth = 1.5;
    cCtx.beginPath();
    rCtx.beginPath();
    bCtx.beginPath();
    let x = sx;
    cCtx.moveTo(x, 0);
    rCtx.moveTo(x, 0);
    bCtx.moveTo(x, 0);
    for (let y = 32; y <= size; y += 32) {
      x += (rand() - 0.5) * 14;
      cCtx.lineTo(x, y);
      rCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    rCtx.stroke();
    bCtx.stroke();
  }

  // Dense mineral aggregate speckle (color + roughness + bump micro-relief)
  for (let i = 0; i < 24000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = rand() > 0.72 ? 2 : 1;
    const h = rand() > 0.72 ? 2 : 1;
    const bright = rand();

    if (bright > 0.65) {
      const shade = 104 + Math.floor(rand() * 34);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 3}, ${shade + 6}, 0.28)`;
      rCtx.fillStyle = 'rgba(182, 182, 182, 0.4)'; // slightly glossier stone flecks
      bCtx.fillStyle = 'rgba(184, 184, 184, 0.45)';
    } else if (bright < 0.32) {
      const shade = 44 + Math.floor(rand() * 20);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.34)`;
      rCtx.fillStyle = 'rgba(244, 244, 244, 0.45)'; // matte pores
      bCtx.fillStyle = 'rgba(72, 72, 72, 0.5)';
    } else {
      const shade = 74 + Math.floor(rand() * 24);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 9}, 0.22)`;
      rCtx.fillStyle = 'rgba(218, 218, 218, 0.3)';
      bCtx.fillStyle = 'rgba(142, 142, 142, 0.3)';
    }

    cCtx.fillRect(x, y, w, h);
    rCtx.fillRect(x, y, w, h);
    bCtx.fillRect(x, y, w, h);
  }

  const configure = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatCount, repeatCount);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  return {
    map: configure(colorCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  };
}

function createSidewalkMaps() {
  const size = 512;
  const cells = 6;
  const step = size / cells;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const rand = mulberry32(202);

  // Per-slab subtle concrete color & roughness variation
  for (let gx = 0; gx < cells; gx++) {
    for (let gy = 0; gy < cells; gy++) {
      const tone = 204 + Math.floor(rand() * 20);
      const warm = Math.floor(rand() * 8);
      cCtx.fillStyle = `rgb(${tone + warm}, ${tone + Math.floor(warm * 0.55)}, ${tone - 5})`;
      cCtx.fillRect(gx * step, gy * step, step, step);

      const rough = 188 + Math.floor(rand() * 34); // ~0.74–0.87 brushed concrete
      rCtx.fillStyle = `rgb(${rough}, ${rough}, ${rough})`;
      rCtx.fillRect(gx * step, gy * step, step, step);

      const bump = 136 + Math.floor(rand() * 18);
      bCtx.fillStyle = `rgb(${bump}, ${bump}, ${bump})`;
      bCtx.fillRect(gx * step, gy * step, step, step);
    }
  }

  // Subtle foot-traffic wear mottling
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 24 + rand() * 58;
    const cGrad = cCtx.createRadialGradient(x, y, 4, x, y, rad);
    cGrad.addColorStop(0, rand() > 0.5 ? 'rgba(162, 152, 138, 0.14)' : 'rgba(246, 240, 228, 0.14)');
    cGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cCtx.fillStyle = cGrad;
    cCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

    const rGrad = rCtx.createRadialGradient(x, y, 4, x, y, rad);
    rGrad.addColorStop(0, 'rgba(168, 168, 168, 0.3)');
    rGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Brushed sand/aggregate speckle
  for (let i = 0; i < 16000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const sz = rand() > 0.78 ? 2 : 1;
    const v = rand();
    if (v > 0.55) {
      const shade = 222 + Math.floor(rand() * 26);
      cCtx.fillStyle = `rgba(${shade}, ${shade - 3}, ${shade - 9}, 0.24)`;
      rCtx.fillStyle = 'rgba(182, 182, 182, 0.28)';
      bCtx.fillStyle = 'rgba(176, 176, 176, 0.38)';
    } else {
      const shade = 160 + Math.floor(rand() * 32);
      cCtx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 10}, 0.24)`;
      rCtx.fillStyle = 'rgba(235, 235, 235, 0.32)';
      bCtx.fillStyle = 'rgba(98, 98, 98, 0.38)';
    }
    cCtx.fillRect(x, y, sz, sz);
    rCtx.fillRect(x, y, sz, sz);
    bCtx.fillRect(x, y, sz, sz);
  }

  // Recessed expansion joint lines across slab grid
  for (let p = 0; p <= cells; p++) {
    const pos = p * step;
    cCtx.strokeStyle = 'rgba(95, 92, 86, 0.48)';
    cCtx.lineWidth = 3.5;
    rCtx.strokeStyle = 'rgb(246, 246, 246)';
    rCtx.lineWidth = 4.5;
    bCtx.strokeStyle = 'rgb(36, 36, 36)';
    bCtx.lineWidth = 4.5;

    cCtx.beginPath();
    cCtx.moveTo(pos, 0);
    cCtx.lineTo(pos, size);
    cCtx.moveTo(0, pos);
    cCtx.lineTo(size, pos);
    cCtx.stroke();

    rCtx.beginPath();
    rCtx.moveTo(pos, 0);
    rCtx.lineTo(pos, size);
    rCtx.moveTo(0, pos);
    rCtx.lineTo(size, pos);
    rCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(pos, 0);
    bCtx.lineTo(pos, size);
    bCtx.moveTo(0, pos);
    bCtx.lineTo(size, pos);
    bCtx.stroke();
  }

  // Chamfered sunlit outer curb border lip
  cCtx.strokeStyle = 'rgba(250, 246, 236, 0.72)';
  cCtx.lineWidth = 14;
  cCtx.strokeRect(7, 7, size - 14, size - 14);
  bCtx.strokeStyle = 'rgb(218, 218, 218)';
  bCtx.lineWidth = 12;
  bCtx.strokeRect(6, 6, size - 12, size - 12);

  const configure = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  return {
    map: configure(colorCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  };
}

function createFacadeTexture(rows, cols, seed) {
  const width = 256;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(seed);

  // Neutral near-white concrete so instanceColor vibrantly tints each building
  ctx.fillStyle = '#f2f2f0';
  ctx.fillRect(0, 0, width, height);

  // Subtle floor ledge bands
  const cellW = width / cols;
  const cellH = height / rows;

  for (let r = 0; r < rows; r++) {
    const yFloor = r * cellH;
    // Slight tonal variation per floor slab
    const slabShade = 228 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${slabShade}, ${slabShade}, ${slabShade - 2})`;
    ctx.fillRect(0, yFloor, width, cellH);

    // Subtle horizontal trim shadow
    ctx.fillStyle = 'rgba(70, 80, 95, 0.14)';
    ctx.fillRect(0, yFloor + cellH - Math.max(2, cellH * 0.08), width, Math.max(2, cellH * 0.08));

    // Ground floor storefront band on the bottom row
    const isGroundRow = r === rows - 1;
    const padX = cellW * (isGroundRow ? 0.14 : 0.22);
    const padY = cellH * (isGroundRow ? 0.14 : 0.18);
    const winW = Math.max(4, cellW - padX * 2);
    const winH = Math.max(4, cellH - padY * 2);

    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + padX;
      const wy = yFloor + padY;

      // Window recess frame
      ctx.fillStyle = 'rgba(55, 68, 82, 0.28)';
      ctx.fillRect(wx - 1.5, wy - 1.5, winW + 3, winH + 3);

      // Glass pane (bright sky-tinted neutral so buildings feel sunlit)
      const glint = rand();
      let paneColor = '#6f879e';
      if (glint > 0.8) paneColor = '#b4cfe3';
      else if (glint > 0.6) paneColor = '#8ea9c2';
      else if (glint < 0.16) paneColor = '#566b80';

      ctx.fillStyle = paneColor;
      ctx.fillRect(wx, wy, winW, winH);

      // Vertical center mullion
      ctx.fillStyle = 'rgba(240, 244, 248, 0.32)';
      ctx.fillRect(wx + winW * 0.5 - 0.75, wy, 1.5, winH);

      // Diagonal daylight sheen on glass
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(wx, wy, winW * 0.4, winH * 0.52);

      // Window sill
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(wx - 1, wy + winH, winW + 2, 2);
    }
  }

  // Slight base plinth shade
  ctx.fillStyle = 'rgba(50, 58, 70, 0.12)';
  ctx.fillRect(0, height - 10, width, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSkyDome(sunDirection, horizonColorHex = 0xdcebf7) {
  const skyGeo = new THREE.SphereGeometry(760, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x1a72d4) },
      uMidColor: { value: new THREE.Color(0x4ea8f0) },
      uHorizonColor: { value: new THREE.Color(horizonColorHex) },
      uSunWarmColor: { value: new THREE.Color(0xffe1ad) },
      uSunColor: { value: new THREE.Color(0xfff0c8) },
      uSunDir: { value: sunDirection.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunWarmColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Bright sunny blue gradient emerging cleanly right above the soft horizon haze
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.14, h));
        col = mix(col, uTopColor, smoothstep(0.14, 0.72, h));

        // Subtle golden-hour horizon warmth near the sun azimuth
        vec2 horiz = dir.xz;
        float horizLen = length(horiz);
        vec2 sunHorizDir = normalize(uSunDir.xz);
        float sunAzimuth = horizLen > 0.001 ? pow(max(dot(horiz / horizLen, sunHorizDir), 0.0), 3.0) : 0.0;
        float hazeBand = pow(1.0 - h, 8.5);
        col = mix(col, mix(uHorizonColor, uSunWarmColor, sunAzimuth * 0.55), hazeBand * 0.85);

        // Soft Mie scattering halo + crisp sun disc
        float sunDot = max(dot(dir, uSunDir), 0.0);
        float halo = pow(sunDot, 10.0) * 0.22 + pow(sunDot, 48.0) * 0.32;
        float disc = smoothstep(0.9972, 0.9992, sunDot) * 1.1;
        col += uSunColor * (halo + disc);

        // Keep below-horizon hemisphere identical to fog color so zero seam ever appears
        if (dir.y < 0.0) {
          col = uHorizonColor;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.frustumCulled = false;
  return { mesh, geo: skyGeo, mat: skyMat };
}

function buildInstanced(geometry, material, transforms, colors, options = {}) {
  const count = transforms.length;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = options.castShadow ?? false;
  mesh.receiveShadow = options.receiveShadow ?? false;
  mesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const t = transforms[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    dummy.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    if (colors && colors[i] !== undefined) {
      color.setHex(colors[i]);
      mesh.setColorAt(i, color);
    }
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function addStaticBoxCollider(world, RAPIER, x, y, z, w, h, d) {
  const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z);
  const body = world.createRigidBody(bodyDesc);
  const colDesc = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setFriction(0.0);
  return world.createCollider(colDesc, body);
}

function addStaticCylinderCollider(world, RAPIER, x, y, z, halfHeight, radius) {
  const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z);
  const body = world.createRigidBody(bodyDesc);
  const colDesc = RAPIER.ColliderDesc.cylinder(halfHeight, radius).setFriction(0.0);
  return world.createCollider(colDesc, body);
}

export function createCity(
  scene,
  world,
  RAPIER,
  sunDirection = new THREE.Vector3(0.7, 0.48, 0.53),
  horizonColorHex = 0xdcebf7
) {
  const rand = mulberry32(20261231);
  const disposables = [];
  const cityGroup = new THREE.Group();
  cityGroup.name = 'SunnyBayCity';
  scene.add(cityGroup);

  const track = (geo, mat, tex) => {
    if (geo) disposables.push(geo);
    if (mat) disposables.push(mat);
    if (tex) disposables.push(tex);
  };

  // Sky dome (centered on camera XZ in update() so zero parallax/edge appears)
  const sky = createSkyDome(sunDirection, horizonColorHex);
  cityGroup.add(sky.mesh);
  track(sky.geo, sky.mat);

  // Asphalt ground base plane (960m apron dissolves cleanly into horizon fog) + physics ground collider
  const groundSize = 960;
  const physicsGroundSize = 520;
  const asphaltMaps = createAsphaltMaps(112);
  const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: asphaltMaps.map,
    roughnessMap: asphaltMaps.roughnessMap,
    bumpMap: asphaltMaps.bumpMap,
    bumpScale: 0.045,
    roughness: 1.0,
    metalness: 0.04,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.position.y = 0;
  cityGroup.add(groundMesh);
  track(groundGeo, groundMat, asphaltMaps.map);
  track(null, null, asphaltMaps.roughnessMap);
  track(null, null, asphaltMaps.bumpMap);

  addStaticBoxCollider(world, RAPIER, 0, -0.5, 0, physicsGroundSize, 1, physicsGroundSize);

  // Helpers to locate roads (-168..+168) and blocks (-147..+147)
  const roadCoord = (i) => -HALF_SPAN + ROAD_WIDTH / 2 + i * CELL_PITCH;
  const blockCoord = (i) => -HALF_SPAN + ROAD_WIDTH + BLOCK_TOTAL / 2 + i * CELL_PITCH;

  // Road markings: yellow dashed centerlines & white crosswalks/stop bars
  const yellowMarks = [];
  const whiteMarks = [];

  for (let r = 0; r <= BLOCKS; r++) {
    const rc = roadCoord(r);
    for (let seg = 0; seg < BLOCKS; seg++) {
      const segCenter = blockCoord(seg);
      // 3 dashed yellow centerlines strictly between intersection stop bars
      for (const offset of [-6.8, 0, 6.8]) {
        // East-West road
        yellowMarks.push({ x: segCenter + offset, y: 0.025, z: rc, sx: 3.4, sy: 1, sz: 0.24 });
        // North-South road
        yellowMarks.push({ x: rc, y: 0.025, z: segCenter + offset, sx: 0.24, sy: 1, sz: 3.4 });
      }
    }
  }

  // Zebra crosswalk stripes & stop bars around intersections
  for (let ix = 0; ix <= BLOCKS; ix++) {
    for (let iz = 0; iz <= BLOCKS; iz++) {
      const cx = roadCoord(ix);
      const cz = roadCoord(iz);
      const hasNorth = iz > 0;
      const hasSouth = iz < BLOCKS;
      const hasWest = ix > 0;
      const hasEast = ix < BLOCKS;

      const stripeCount = 5;
      const stripeSpan = 8.4;
      const stripeStep = stripeSpan / (stripeCount - 1);

      // North & South crosswalks
      if (hasNorth) {
        const z = cz - ROAD_WIDTH / 2 - 1.5;
        for (let s = 0; s < stripeCount; s++) {
          const sx = cx - stripeSpan / 2 + s * stripeStep;
          whiteMarks.push({ x: sx, y: 0.026, z, sx: 0.72, sy: 1, sz: 2.2 });
        }
        whiteMarks.push({ x: cx + 2.8, y: 0.026, z: z - 1.9, sx: 4.8, sy: 1, sz: 0.36 });
      }
      if (hasSouth) {
        const z = cz + ROAD_WIDTH / 2 + 1.5;
        for (let s = 0; s < stripeCount; s++) {
          const sx = cx - stripeSpan / 2 + s * stripeStep;
          whiteMarks.push({ x: sx, y: 0.026, z, sx: 0.72, sy: 1, sz: 2.2 });
        }
        whiteMarks.push({ x: cx - 2.8, y: 0.026, z: z + 1.9, sx: 4.8, sy: 1, sz: 0.36 });
      }
      // West & East crosswalks
      if (hasWest) {
        const x = cx - ROAD_WIDTH / 2 - 1.5;
        for (let s = 0; s < stripeCount; s++) {
          const sz = cz - stripeSpan / 2 + s * stripeStep;
          whiteMarks.push({ x, y: 0.026, z: sz, sx: 2.2, sy: 1, sz: 0.72 });
        }
        whiteMarks.push({ x: x - 1.9, y: 0.026, z: cz - 2.8, sx: 0.36, sy: 1, sz: 4.8 });
      }
      if (hasEast) {
        const x = cx + ROAD_WIDTH / 2 + 1.5;
        for (let s = 0; s < stripeCount; s++) {
          const sz = cz - stripeSpan / 2 + s * stripeStep;
          whiteMarks.push({ x, y: 0.026, z: sz, sx: 2.2, sy: 1, sz: 0.72 });
        }
        whiteMarks.push({ x: x + 1.9, y: 0.026, z: cz + 2.8, sx: 0.36, sy: 1, sz: 4.8 });
      }
    }
  }

  const markPlaneGeo = new THREE.PlaneGeometry(1, 1);
  markPlaneGeo.rotateX(-Math.PI / 2);

  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf6ca4f,
    roughness: 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf5f1e8,
    roughness: 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  cityGroup.add(buildInstanced(markPlaneGeo, yellowMat, yellowMarks, null, { receiveShadow: true }));
  cityGroup.add(buildInstanced(markPlaneGeo, whiteMat, whiteMarks, null, { receiveShadow: true }));
  track(markPlaneGeo, yellowMat);
  track(null, whiteMat);

  // Sidewalks, Parks, Buildings, Rooftop details, Streetlights, Trees
  const sidewalkTransforms = [];
  const parkLawns = [];
  const parkPaths = [];
  const fountainRims = [];
  const fountainWaters = [];

  const lowBuildings = [];
  const lowColors = [];
  const midBuildings = [];
  const midColors = [];
  const tallBuildings = [];
  const tallColors = [];

  const roofParapets = [];
  const roofParapetColors = [];
  const roofUnits = [];
  const roofUnitColors = [];

  const lampPoles = [];
  const lampArms = [];
  const lampBulbs = [];

  const treeTrunks = [];
  const treeCanopies = [];
  const treeColors = [];

  let totalBuildingColliders = 0;

  const pushBuilding = (cx, cz, w, h, d, colorHex, addCrown = true) => {
    const cy = SIDEWALK_HEIGHT + h / 2;
    const t = { x: cx, y: cy, z: cz, sx: w, sy: h, sz: d };

    if (h < 15) {
      lowBuildings.push(t);
      lowColors.push(colorHex);
    } else if (h < 28) {
      midBuildings.push(t);
      midColors.push(colorHex);
    } else {
      tallBuildings.push(t);
      tallColors.push(colorHex);
    }

    // Matching exact static physics collider
    addStaticBoxCollider(world, RAPIER, cx, cy, cz, w, h, d);
    totalBuildingColliders++;

    if (addCrown) {
      // Subtle rooftop parapet rim cap
      const capColor = ROOF_COLORS[Math.floor(rand() * ROOF_COLORS.length)];
      roofParapets.push({
        x: cx,
        y: SIDEWALK_HEIGHT + h + 0.25,
        z: cz,
        sx: w + 0.35,
        sy: 0.5,
        sz: d + 0.35,
      });
      roofParapetColors.push(capColor);

      // Rooftop mechanical unit or penthouse accent
      if (rand() > 0.25 && w >= 5 && d >= 5) {
        const uw = Math.min(w * 0.45, 2.2 + rand() * 3.0);
        const ud = Math.min(d * 0.45, 2.2 + rand() * 3.0);
        const uh = 1.1 + rand() * 1.8;
        const ox = (rand() - 0.5) * (w - uw - 1.2);
        const oz = (rand() - 0.5) * (d - ud - 1.2);
        roofUnits.push({
          x: cx + ox,
          y: SIDEWALK_HEIGHT + h + 0.5 + uh / 2,
          z: cz + oz,
          sx: uw,
          sy: uh,
          sz: ud,
        });
        roofUnitColors.push(rand() > 0.45 ? 0xd9dee6 : 0xb0bac7);
      }
    }
  };

  const pushStreetlight = (x, z, rotY) => {
    const poleH = 6.2;
    lampPoles.push({ x, y: SIDEWALK_HEIGHT + poleH / 2, z, sx: 1, sy: 1, sz: 1 });
    const dirX = Math.sin(rotY);
    const dirZ = Math.cos(rotY);
    lampArms.push({
      x: x + dirX * 0.85,
      y: SIDEWALK_HEIGHT + poleH - 0.15,
      z: z + dirZ * 0.85,
      ry: rotY,
      sx: 1,
      sy: 1,
      sz: 1,
    });
    lampBulbs.push({
      x: x + dirX * 1.55,
      y: SIDEWALK_HEIGHT + poleH - 0.3,
      z: z + dirZ * 1.55,
      ry: rotY,
      sx: 1,
      sy: 1,
      sz: 1,
    });
    addStaticCylinderCollider(world, RAPIER, x, SIDEWALK_HEIGHT + poleH / 2, z, poleH / 2, 0.14);
  };

  const pushTree = (x, z, scale = 1) => {
    const trunkH = 2.4 * scale;
    treeTrunks.push({
      x,
      y: SIDEWALK_HEIGHT + trunkH / 2,
      z,
      sx: scale,
      sy: scale,
      sz: scale,
    });
    const color = TREE_COLORS[Math.floor(rand() * TREE_COLORS.length)];
    treeCanopies.push({
      x,
      y: SIDEWALK_HEIGHT + trunkH + 1.35 * scale,
      z,
      ry: rand() * Math.PI * 2,
      sx: 1.05 * scale,
      sy: 1.2 * scale,
      sz: 1.05 * scale,
    });
    treeColors.push(color);
    addStaticCylinderCollider(world, RAPIER, x, SIDEWALK_HEIGHT + trunkH / 2, z, trunkH / 2, 0.24 * scale);
  };

  let landmarkTop = null;

  for (let bx = 0; bx < BLOCKS; bx++) {
    for (let bz = 0; bz < BLOCKS; bz++) {
      const cx = blockCoord(bx);
      const cz = blockCoord(bz);

      sidewalkTransforms.push({ x: cx, y: SIDEWALK_HEIGHT / 2, z: cz, sx: 1, sy: 1, sz: 1 });
      addStaticBoxCollider(
        world,
        RAPIER,
        cx,
        SIDEWALK_HEIGHT / 2,
        cz,
        BLOCK_TOTAL,
        SIDEWALK_HEIGHT,
        BLOCK_TOTAL
      );

      // Streetlights at two diagonal corners facing into adjacent avenues
      const lampInset = BLOCK_TOTAL / 2 - 1.1;
      if ((bx + bz) % 2 === 0) {
        pushStreetlight(cx - lampInset, cz - lampInset, Math.PI);
        pushStreetlight(cx + lampInset, cz + lampInset, 0);
      } else {
        pushStreetlight(cx + lampInset, cz - lampInset, Math.PI * 0.5);
        pushStreetlight(cx - lampInset, cz + lampInset, -Math.PI * 0.5);
      }

      // Mid-block boulevard trees along inner avenues for lush street-level life
      if (bx === 3 || bx === 4) {
        const treeSide = bx === 3 ? 13.6 : -13.6;
        pushTree(cx + treeSide, cz - 3.5, 0.85 + rand() * 0.18);
        pushTree(cx + treeSide, cz + 5.5, 0.82 + rand() * 0.18);
      }

      const key = `${bx},${bz}`;
      if (PARK_BLOCKS.has(key)) {
        // Lush sunlit pocket park with cross paths, fountain, and perimeter trees
        parkLawns.push({ x: cx, y: SIDEWALK_HEIGHT + 0.03, z: cz, sx: PLOT_SIZE + 0.6, sy: 1, sz: PLOT_SIZE + 0.6 });
        parkPaths.push({ x: cx, y: SIDEWALK_HEIGHT + 0.045, z: cz, sx: PLOT_SIZE + 0.8, sy: 1, sz: 3.6 });
        parkPaths.push({ x: cx, y: SIDEWALK_HEIGHT + 0.045, z: cz, sx: 3.6, sy: 1, sz: PLOT_SIZE + 0.8 });

        fountainRims.push({ x: cx, y: SIDEWALK_HEIGHT + 0.42, z: cz, sx: 1, sy: 1, sz: 1 });
        fountainWaters.push({ x: cx, y: SIDEWALK_HEIGHT + 0.64, z: cz, sx: 1, sy: 1, sz: 1 });
        addStaticCylinderCollider(world, RAPIER, cx, SIDEWALK_HEIGHT + 0.42, cz, 0.42, 3.0);

        // 4 park corner trees
        const tOff = 7.8;
        pushTree(cx - tOff, cz - tOff, 1.05 + rand() * 0.25);
        pushTree(cx + tOff, cz - tOff, 0.95 + rand() * 0.3);
        pushTree(cx - tOff, cz + tOff, 1.0 + rand() * 0.25);
        pushTree(cx + tOff, cz + tOff, 0.9 + rand() * 0.3);
        continue;
      }

      // Distance from central intersection (0, 0) shapes skyline height profile
      const distNorm = Math.hypot(bx - 3.5, bz - 3.5) / 4.95; // 0.14 center .. 1.0 corners
      const isDowntown = distNorm < 0.36;
      const isMidRing = distNorm < 0.65;

      // Iconic central landmark stepped tower on block (3, 3) northwest of spawn
      if (bx === 3 && bz === 3) {
        const towerColor = 0x4ea8de;
        pushBuilding(cx, cz, 19, 10, 19, 0xefe6d5, true);
        pushBuilding(cx, cz, 13.5, 42, 13.5, towerColor, true);
        landmarkTop = { x: cx, y: SIDEWALK_HEIGHT + 42.5, z: cz };
        continue;
      }

      // Choose layout archetype for visual variety and walkable alleys
      const archetype = rand();
      const pickColor = () => BUILDING_PALETTE[Math.floor(rand() * BUILDING_PALETTE.length)];

      if (isDowntown && archetype < 0.45) {
        // Single grand tower on a wider podium
        const podH = 5.5 + rand() * 4.5;
        const w = 15 + rand() * 6;
        const d = 15 + rand() * 6;
        const towerH = 26 + rand() * 19;
        const baseColor = pickColor();
        const podColor = rand() > 0.4 ? 0xefe6d5 : baseColor;
        pushBuilding(cx, cz, 22, podH, 22, podColor, true);
        pushBuilding(cx + (rand() - 0.5) * 2, cz + (rand() - 0.5) * 2, w * 0.72, towerH, d * 0.72, baseColor, true);
      } else if (archetype < 0.5) {
        // 2×2 sub-plot block with walkable cross-alleys
        const subOffsets = [
          [-6.5, -6.5],
          [6.5, -6.5],
          [-6.5, 6.5],
          [6.5, 6.5],
        ];
        for (const [ox, oz] of subOffsets) {
          if (rand() < 0.14) {
            // Small sunlit courtyard pocket tree
            pushTree(cx + ox, cz + oz, 0.85 + rand() * 0.25);
            continue;
          }
          const w = 8.4 + rand() * 2.2;
          const d = 8.4 + rand() * 2.2;
          let h;
          if (isDowntown) h = 15 + rand() * 24;
          else if (isMidRing) h = 10 + rand() * 18;
          else h = 6.5 + rand() * 11;
          pushBuilding(cx + ox, cz + oz, w, h, d, pickColor(), true);
        }
      } else {
        // Twin rectangular slabs separated by a central promenade alley
        const horiz = rand() > 0.5;
        const gap = 3.2;
        const mainSpan = 22.4;
        const sliceSpan = (mainSpan - gap) / 2;
        for (const sign of [-1, 1]) {
          const w = horiz ? mainSpan - rand() * 2.4 : sliceSpan - rand() * 1.4;
          const d = horiz ? sliceSpan - rand() * 1.4 : mainSpan - rand() * 2.4;
          const ox = horiz ? 0 : sign * (sliceSpan / 2 + gap / 2);
          const oz = horiz ? sign * (sliceSpan / 2 + gap / 2) : 0;
          let h;
          if (isDowntown) h = 18 + rand() * 24;
          else if (isMidRing) h = 11 + rand() * 18;
          else h = 7 + rand() * 12;
          pushBuilding(cx + ox, cz + oz, w, h, d, pickColor(), true);
        }
      }
    }
  }

  // Sidewalk instanced mesh with procedural concrete slab diffuse, roughness, and bump maps
  const sidewalkMaps = createSidewalkMaps();
  const sidewalkGeo = new THREE.BoxGeometry(BLOCK_TOTAL, SIDEWALK_HEIGHT, BLOCK_TOTAL);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkMaps.map,
    roughnessMap: sidewalkMaps.roughnessMap,
    bumpMap: sidewalkMaps.bumpMap,
    bumpScale: 0.055,
    roughness: 1.0,
    metalness: 0.02,
  });
  cityGroup.add(buildInstanced(sidewalkGeo, sidewalkMat, sidewalkTransforms, null, { receiveShadow: true }));
  track(sidewalkGeo, sidewalkMat, sidewalkMaps.map);
  track(null, null, sidewalkMaps.roughnessMap);
  track(null, null, sidewalkMaps.bumpMap);

  // Pocket park meshes
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x5ab059,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pathMat = new THREE.MeshStandardMaterial({
    color: 0xe6dfd2,
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  cityGroup.add(buildInstanced(markPlaneGeo, grassMat, parkLawns, null, { receiveShadow: true }));
  cityGroup.add(buildInstanced(markPlaneGeo, pathMat, parkPaths, null, { receiveShadow: true }));
  track(null, grassMat);
  track(null, pathMat);

  // Park fountains
  const fountainRimGeo = new THREE.CylinderGeometry(3.0, 3.2, 0.84, 20);
  const fountainRimMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.78 });
  const fountainWaterGeo = new THREE.CylinderGeometry(2.55, 2.55, 0.14, 20);
  const fountainWaterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.15,
    metalness: 0.18,
  });
  cityGroup.add(buildInstanced(fountainRimGeo, fountainRimMat, fountainRims, null, { castShadow: true, receiveShadow: true }));
  cityGroup.add(buildInstanced(fountainWaterGeo, fountainWaterMat, fountainWaters, null, { receiveShadow: true }));
  track(fountainRimGeo, fountainRimMat);
  track(fountainWaterGeo, fountainWaterMat);

  // Building pools with height-matched window rows
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const lowTex = createFacadeTexture(3, 4, 303);
  const midTex = createFacadeTexture(6, 4, 404);
  const tallTex = createFacadeTexture(10, 4, 505);

  const lowMat = new THREE.MeshStandardMaterial({ map: lowTex, roughness: 0.72, metalness: 0.08 });
  const midMat = new THREE.MeshStandardMaterial({ map: midTex, roughness: 0.65, metalness: 0.12 });
  const tallMat = new THREE.MeshStandardMaterial({ map: tallTex, roughness: 0.52, metalness: 0.18 });

  if (lowBuildings.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, lowMat, lowBuildings, lowColors, { castShadow: true, receiveShadow: true }));
  }
  if (midBuildings.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, midMat, midBuildings, midColors, { castShadow: true, receiveShadow: true }));
  }
  if (tallBuildings.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, tallMat, tallBuildings, tallColors, { castShadow: true, receiveShadow: true }));
  }
  track(unitBoxGeo, lowMat, lowTex);
  track(null, midMat, midTex);
  track(null, tallMat, tallTex);

  // Rooftop parapets & mechanical units
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.06 });
  if (roofParapets.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, roofMat, roofParapets, roofParapetColors, { castShadow: true, receiveShadow: true }));
  }
  if (roofUnits.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, roofMat, roofUnits, roofUnitColors, { castShadow: true, receiveShadow: true }));
  }
  track(null, roofMat);

  // Landmark rooftop spire/beacon on central tower
  if (landmarkTop) {
    const spireGeo = new THREE.CylinderGeometry(0.18, 0.55, 16, 10);
    const spireMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.65, roughness: 0.35 });
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.set(landmarkTop.x, landmarkTop.y + 8, landmarkTop.z);
    cityGroup.add(spire);

    const beaconGeo = new THREE.SphereGeometry(0.65, 12, 10);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff595e,
      emissive: 0xff595e,
      emissiveIntensity: 1.2,
      roughness: 0.3,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(landmarkTop.x, landmarkTop.y + 16.2, landmarkTop.z);
    cityGroup.add(beacon);

    track(spireGeo, spireMat);
    track(beaconGeo, beaconMat);
  }

  // Streetlights (3 InstancedMeshes, 0 PointLights for 60 FPS mobile performance)
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 6.2, 7);
  const armGeo = new THREE.BoxGeometry(0.16, 0.14, 1.75);
  const bulbGeo = new THREE.BoxGeometry(0.38, 0.16, 0.62);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x364152, metalness: 0.55, roughness: 0.5 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffd57d,
    emissiveIntensity: 0.75,
    roughness: 0.25,
  });

  cityGroup.add(buildInstanced(poleGeo, poleMat, lampPoles, null, { castShadow: true, receiveShadow: true }));
  cityGroup.add(buildInstanced(armGeo, poleMat, lampArms, null, { castShadow: false }));
  cityGroup.add(buildInstanced(bulbGeo, bulbMat, lampBulbs, null, { castShadow: false }));
  track(poleGeo, poleMat);
  track(armGeo, null);
  track(bulbGeo, bulbMat);

  // Low-poly trees (2 InstancedMeshes)
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.4, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a543e, roughness: 0.94 });
  const canopyGeo = new THREE.DodecahedronGeometry(1.75, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });

  if (treeTrunks.length) {
    cityGroup.add(buildInstanced(trunkGeo, trunkMat, treeTrunks, null, { castShadow: true, receiveShadow: true }));
    cityGroup.add(buildInstanced(canopyGeo, canopyMat, treeCanopies, treeColors, { castShadow: true, receiveShadow: true }));
  }
  track(trunkGeo, trunkMat);
  track(canopyGeo, canopyMat);

  // Outer perimeter seawall curb + static boundary walls keeping player inside city
  const wallHeight = 1.15;
  const wallThick = 1.2;
  const wallSpan = CITY_SPAN + wallThick * 2;
  const wallOffset = HALF_SPAN + wallThick / 2;
  const perimeterTransforms = [
    { x: 0, y: wallHeight / 2, z: -wallOffset, sx: wallSpan, sy: wallHeight, sz: wallThick },
    { x: 0, y: wallHeight / 2, z: wallOffset, sx: wallSpan, sy: wallHeight, sz: wallThick },
    { x: -wallOffset, y: wallHeight / 2, z: 0, sx: wallThick, sy: wallHeight, sz: wallSpan },
    { x: wallOffset, y: wallHeight / 2, z: 0, sx: wallThick, sy: wallHeight, sz: wallSpan },
  ];
  const perimeterMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.86 });
  cityGroup.add(buildInstanced(unitBoxGeo, perimeterMat, perimeterTransforms, null, { receiveShadow: true, castShadow: true }));
  track(null, perimeterMat);

  // Taller invisible physics barrier walls
  addStaticBoxCollider(world, RAPIER, 0, 5, -wallOffset, wallSpan, 10, wallThick);
  addStaticBoxCollider(world, RAPIER, 0, 5, wallOffset, wallSpan, 10, wallThick);
  addStaticBoxCollider(world, RAPIER, -wallOffset, 5, 0, wallThick, 10, wallSpan);
  addStaticBoxCollider(world, RAPIER, wallOffset, 5, 0, wallThick, 10, wallSpan);

  // Spawn in the open central intersection facing north (-Z) with an unobstructed skyline view
  const spawnPosition = new THREE.Vector3(0, 1.0, 2.0);

  return {
    spawnPosition,
    stats: {
      blocks: BLOCKS * BLOCKS,
      buildings: totalBuildingColliders,
      streetlights: lampPoles.length,
      trees: treeTrunks.length,
    },
    update(camera) {
      sky.mesh.position.set(camera.position.x, 0, camera.position.z);
    },
    dispose() {
      scene.remove(cityGroup);
      for (const item of disposables) {
        if (item && typeof item.dispose === 'function') {
          item.dispose();
        }
      }
    },
  };
}
