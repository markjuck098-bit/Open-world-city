import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
const TREE_COLORS = [0x4c9e47, 0x59ad51, 0x3e8d44, 0x67b355, 0x459a58];
const SHRUB_COLORS = [0x3c8a45, 0x4e9e4c, 0x347d42, 0x58a656];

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

function makeCanvas(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function configureTex(canvas, isColor, repeatX = 1, repeatY = repeatX) {
  const tex = new THREE.CanvasTexture(canvas);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// =============================================================================
// Procedural Surface Maps (zero external requests, fast startup on mobile)
// =============================================================================

function createAsphaltMaps(repeatCount) {
  const size = 512;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);

  // Dark gritty dusk asphalt base (matches coastal sunset reference)
  cCtx.fillStyle = '#363b45';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(214, 214, 214)';
  rCtx.fillRect(0, 0, size, size);
  // Dry mineral grit is non-metallic (~0.03); wet/oil streaks rise to ~0.34
  mCtx.fillStyle = 'rgb(8, 8, 8)';
  mCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(101);

  // Seamless weathering & subtle damp sheen patches catching sunset sky & streetlights
  for (let i = 0; i < 48; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 28 + rand() * 96;
    const isDamp = rand() > 0.42;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        const cGrad = cCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
        cGrad.addColorStop(0, isDamp ? 'rgba(18, 21, 28, 0.28)' : 'rgba(92, 96, 104, 0.16)');
        cGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        cCtx.fillStyle = cGrad;
        cCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);

        const rGrad = rCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
        // Damp patches drop roughness low (~0.24) so streetlights & taillights shimmer cleanly
        rGrad.addColorStop(0, isDamp ? 'rgba(62, 62, 62, 0.72)' : 'rgba(242, 242, 242, 0.45)');
        rGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        rCtx.fillStyle = rGrad;
        rCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);

        if (isDamp) {
          const mGrad = mCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
          mGrad.addColorStop(0, 'rgba(92, 92, 92, 0.65)');
          mGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          mCtx.fillStyle = mGrad;
          mCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
        }
      }
    }
  }

  // Elongated tire-track damp wear bands for believable specular streaks
  for (let t = 0; t < 8; t++) {
    const bandX = rand() * size;
    const bandW = 14 + rand() * 22;
    const gC = cCtx.createLinearGradient(bandX - bandW, 0, bandX + bandW, 0);
    gC.addColorStop(0, 'rgba(0,0,0,0)');
    gC.addColorStop(0.5, 'rgba(20, 24, 32, 0.18)');
    gC.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = gC;
    cCtx.fillRect(bandX - bandW, 0, bandW * 2, size);

    const gR = rCtx.createLinearGradient(bandX - bandW, 0, bandX + bandW, 0);
    gR.addColorStop(0, 'rgba(0,0,0,0)');
    gR.addColorStop(0.5, 'rgba(78, 78, 78, 0.62)');
    gR.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = gR;
    rCtx.fillRect(bandX - bandW, 0, bandW * 2, size);

    const gM = mCtx.createLinearGradient(bandX - bandW, 0, bandX + bandW, 0);
    gM.addColorStop(0, 'rgba(0,0,0,0)');
    gM.addColorStop(0.5, 'rgba(76, 76, 76, 0.55)');
    gM.addColorStop(1, 'rgba(0,0,0,0)');
    mCtx.fillStyle = gM;
    mCtx.fillRect(bandX - bandW, 0, bandW * 2, size);
  }

  // Subtle asphalt tar cracks
  cCtx.strokeStyle = 'rgba(18, 21, 26, 0.34)';
  rCtx.strokeStyle = 'rgba(72, 72, 72, 0.62)';
  mCtx.strokeStyle = 'rgba(62, 62, 62, 0.55)';
  bCtx.strokeStyle = 'rgba(76, 76, 76, 0.5)';
  for (let s = 0; s < 6; s++) {
    let x = rand() * size;
    cCtx.lineWidth = 1.6;
    rCtx.lineWidth = 2.4;
    mCtx.lineWidth = 2.0;
    bCtx.lineWidth = 1.6;
    cCtx.beginPath();
    rCtx.beginPath();
    mCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(x, 0);
    rCtx.moveTo(x, 0);
    mCtx.moveTo(x, 0);
    bCtx.moveTo(x, 0);
    for (let y = 32; y <= size; y += 32) {
      x += (rand() - 0.5) * 14;
      cCtx.lineTo(x, y);
      rCtx.lineTo(x, y);
      mCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    rCtx.stroke();
    mCtx.stroke();
    bCtx.stroke();
  }

  // Fine mineral aggregate speckle
  for (let i = 0; i < 24000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = rand() > 0.72 ? 2 : 1;
    const h = rand() > 0.72 ? 2 : 1;
    const bright = rand();
    if (bright > 0.66) {
      const shade = 78 + Math.floor(rand() * 34);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.28)`;
      rCtx.fillStyle = 'rgba(155, 155, 155, 0.38)';
      bCtx.fillStyle = 'rgba(188, 188, 188, 0.45)';
    } else if (bright < 0.34) {
      const shade = 26 + Math.floor(rand() * 18);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.34)`;
      rCtx.fillStyle = 'rgba(232, 232, 232, 0.42)';
      bCtx.fillStyle = 'rgba(68, 68, 68, 0.52)';
    } else {
      const shade = 48 + Math.floor(rand() * 22);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 3}, ${shade + 8}, 0.22)`;
      rCtx.fillStyle = 'rgba(202, 202, 202, 0.28)';
      bCtx.fillStyle = 'rgba(140, 140, 140, 0.3)';
    }
    cCtx.fillRect(x, y, w, h);
    rCtx.fillRect(x, y, w, h);
    bCtx.fillRect(x, y, w, h);
  }

  return {
    map: configureTex(cCan, true, repeatCount),
    roughnessMap: configureTex(rCan, false, repeatCount),
    metalnessMap: configureTex(mCan, false, repeatCount),
    bumpMap: configureTex(bCan, false, repeatCount),
  };
}

function createSidewalkMaps() {
  const size = 512;
  const cells = 6;
  const step = size / cells;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);

  const rand = mulberry32(202);
  for (let gx = 0; gx < cells; gx++) {
    for (let gy = 0; gy < cells; gy++) {
      const tone = 205 + Math.floor(rand() * 18);
      const warm = Math.floor(rand() * 8);
      cCtx.fillStyle = `rgb(${tone + warm}, ${tone + Math.floor(warm * 0.55)}, ${tone - 5})`;
      cCtx.fillRect(gx * step, gy * step, step, step);

      const rough = 194 + Math.floor(rand() * 28); // ~0.76–0.87 matte concrete
      rCtx.fillStyle = `rgb(${rough}, ${rough}, ${rough})`;
      rCtx.fillRect(gx * step, gy * step, step, step);

      const bump = 136 + Math.floor(rand() * 16);
      bCtx.fillStyle = `rgb(${bump}, ${bump}, ${bump})`;
      bCtx.fillRect(gx * step, gy * step, step, step);
    }
  }

  // Foot-traffic wear mottling
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 24 + rand() * 58;
    const cGrad = cCtx.createRadialGradient(x, y, 4, x, y, rad);
    cGrad.addColorStop(0, rand() > 0.5 ? 'rgba(156, 146, 132, 0.14)' : 'rgba(246, 240, 228, 0.14)');
    cGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cCtx.fillStyle = cGrad;
    cCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

    const rGrad = rCtx.createRadialGradient(x, y, 4, x, y, rad);
    rGrad.addColorStop(0, 'rgba(172, 172, 172, 0.28)');
    rGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Brushed grit speckle
  for (let i = 0; i < 16000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const sz = rand() > 0.78 ? 2 : 1;
    if (rand() > 0.55) {
      const shade = 222 + Math.floor(rand() * 26);
      cCtx.fillStyle = `rgba(${shade}, ${shade - 3}, ${shade - 9}, 0.24)`;
      rCtx.fillStyle = 'rgba(186, 186, 186, 0.28)';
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

  // Recessed expansion joint grooves
  for (let p = 0; p <= cells; p++) {
    const pos = p * step;
    cCtx.strokeStyle = 'rgba(92, 89, 82, 0.48)';
    cCtx.lineWidth = 3.2;
    rCtx.strokeStyle = 'rgb(246, 246, 246)';
    rCtx.lineWidth = 4.2;
    bCtx.strokeStyle = 'rgb(34, 34, 34)';
    bCtx.lineWidth = 4.2;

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

  // Beveled bright outer curb highlight rim
  cCtx.strokeStyle = 'rgba(252, 248, 240, 0.78)';
  cCtx.lineWidth = 14;
  cCtx.strokeRect(7, 7, size - 14, size - 14);
  bCtx.strokeStyle = 'rgb(220, 220, 220)';
  bCtx.lineWidth = 12;
  bCtx.strokeRect(6, 6, size - 12, size - 12);

  return {
    map: configureTex(cCan, true),
    roughnessMap: configureTex(rCan, false),
    bumpMap: configureTex(bCan, false),
  };
}

function createWornPaintTexture(baseHex, seed) {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle asphalt grit & tire scuff wear peeking through road paint
  for (let i = 0; i < 1400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(72, 78, 88, 0.12)' : 'rgba(255, 252, 244, 0.14)';
    ctx.fillRect(x, y, 2, 1 + rand() * 3);
  }
  return configureTex(canvas, true);
}

function createGrassMaps() {
  const size = 256;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);

  // Subtle mowed park lawn stripes
  const stripeW = 32;
  for (let x = 0; x < size; x += stripeW) {
    const light = (x / stripeW) % 2 === 0;
    cCtx.fillStyle = light ? '#64ae55' : '#579f4d';
    cCtx.fillRect(x, 0, stripeW, size);
  }
  rCtx.fillStyle = 'rgb(232, 232, 232)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(411);
  for (let i = 0; i < 8500; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = rand();
    cCtx.fillStyle = v > 0.6 ? 'rgba(130, 196, 98, 0.25)' : 'rgba(48, 96, 44, 0.26)';
    cCtx.fillRect(x, y, 1, 2 + (rand() > 0.5 ? 1 : 0));
    bCtx.fillStyle = v > 0.5 ? 'rgba(176, 176, 176, 0.4)' : 'rgba(84, 84, 84, 0.4)';
    bCtx.fillRect(x, y, 1, 2);
    rCtx.fillStyle = v > 0.5 ? 'rgba(218, 218, 218, 0.3)' : 'rgba(244, 244, 244, 0.3)';
    rCtx.fillRect(x, y, 1, 2);
  }

  return {
    map: configureTex(cCan, true, 3, 3),
    roughnessMap: configureTex(rCan, false, 3, 3),
    bumpMap: configureTex(bCan, false, 3, 3),
  };
}

function createPlazaPaverMaps() {
  const size = 256;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);

  const rows = 8;
  const cols = 4;
  const ch = size / rows;
  const cw = size / cols;
  const rand = mulberry32(419);

  cCtx.fillStyle = '#a39a8c';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(242, 242, 242)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(44, 44, 44)';
  bCtx.fillRect(0, 0, size, size);

  // Seamless running-bond warm travertine pavers
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw / 2;
    for (let c = -1; c <= cols; c++) {
      const px = c * cw + offset + 2;
      const py = r * ch + 2;
      const pw = cw - 4;
      const ph = ch - 4;
      const t = 216 + Math.floor(rand() * 20);
      cCtx.fillStyle = `rgb(${t + 8}, ${t}, ${t - 12})`;
      cCtx.fillRect(px, py, pw, ph);

      const rough = 196 + Math.floor(rand() * 28);
      rCtx.fillStyle = `rgb(${rough}, ${rough}, ${rough})`;
      rCtx.fillRect(px, py, pw, ph);

      const bump = 165 + Math.floor(rand() * 26);
      bCtx.fillStyle = `rgb(${bump}, ${bump}, ${bump})`;
      bCtx.fillRect(px, py, pw, ph);
    }
  }

  for (let i = 0; i < 4000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,250,240,0.14)' : 'rgba(130,120,104,0.14)';
    cCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: configureTex(cCan, true, 2, 2),
    roughnessMap: configureTex(rCan, false, 2, 2),
    bumpMap: configureTex(bCan, false, 2, 2),
  };
}

function createBarkMaps() {
  const size = 256;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);

  cCtx.fillStyle = '#6b4c38';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(228, 228, 228)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(120, 120, 120)';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(511);
  // Vertical bark furrows
  for (let i = 0; i < 190; i++) {
    let x = rand() * size;
    const w = 1.5 + rand() * 3.5;
    const dark = rand() > 0.45;
    cCtx.strokeStyle = dark ? 'rgba(54, 34, 22, 0.52)' : 'rgba(136, 102, 74, 0.42)';
    rCtx.strokeStyle = dark ? 'rgb(246, 246, 246)' : 'rgb(198, 198, 198)';
    bCtx.strokeStyle = dark ? 'rgb(42, 42, 42)' : 'rgb(196, 196, 196)';
    cCtx.lineWidth = w;
    rCtx.lineWidth = w;
    bCtx.lineWidth = w;

    cCtx.beginPath();
    rCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(x, 0);
    rCtx.moveTo(x, 0);
    bCtx.moveTo(x, 0);
    for (let y = 24; y <= size; y += 24) {
      x += (rand() - 0.5) * 6;
      cCtx.lineTo(x, y);
      rCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    rCtx.stroke();
    bCtx.stroke();
  }

  // Slight dark moisture/AO near base of trunk
  const baseAo = cCtx.createLinearGradient(0, size * 0.65, 0, size);
  baseAo.addColorStop(0, 'rgba(30, 24, 18, 0)');
  baseAo.addColorStop(1, 'rgba(28, 34, 22, 0.42)');
  cCtx.fillStyle = baseAo;
  cCtx.fillRect(0, size * 0.65, size, size * 0.35);

  return {
    map: configureTex(cCan, true, 1, 1),
    roughnessMap: configureTex(rCan, false, 1, 1),
    bumpMap: configureTex(bCan, false, 1, 1),
  };
}

function createFoliageMaps() {
  const size = 256;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);

  cCtx.fillStyle = '#d4e6ca';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(202, 202, 202)'; // soft waxy leaf sheen (~0.79)
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(110, 110, 110)';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(613);
  for (let i = 0; i < 620; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 5 + rand() * 8;
    const ry = 3 + rand() * 5;
    const rot = rand() * Math.PI * 2;
    const bright = rand();

    cCtx.save();
    rCtx.save();
    bCtx.save();
    cCtx.translate(x, y);
    rCtx.translate(x, y);
    bCtx.translate(x, y);
    cCtx.rotate(rot);
    rCtx.rotate(rot);
    bCtx.rotate(rot);

    if (bright > 0.62) {
      cCtx.fillStyle = 'rgba(244, 255, 226, 0.72)';
      rCtx.fillStyle = 'rgba(155, 155, 155, 0.55)';
      bCtx.fillStyle = 'rgba(218, 218, 218, 0.65)';
    } else if (bright < 0.3) {
      cCtx.fillStyle = 'rgba(118, 158, 110, 0.62)';
      rCtx.fillStyle = 'rgba(232, 232, 232, 0.55)';
      bCtx.fillStyle = 'rgba(58, 58, 58, 0.6)';
    } else {
      cCtx.fillStyle = 'rgba(186, 218, 168, 0.68)';
      rCtx.fillStyle = 'rgba(186, 186, 186, 0.5)';
      bCtx.fillStyle = 'rgba(148, 148, 148, 0.5)';
    }

    cCtx.beginPath();
    cCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    cCtx.fill();
    rCtx.beginPath();
    rCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    rCtx.fill();
    bCtx.beginPath();
    bCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    bCtx.fill();

    cCtx.restore();
    rCtx.restore();
    bCtx.restore();
  }

  return {
    map: configureTex(cCan, true, 1, 1),
    roughnessMap: configureTex(rCan, false, 1, 1),
    bumpMap: configureTex(bCan, false, 1, 1),
  };
}

function createFacadeMaps(rows, cols, seed) {
  const size = 512;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);
  const { canvas: eCan, ctx: eCtx } = makeCanvas(size);
  const rand = mulberry32(seed);

  // Matte plaster/concrete base (roughness ~0.83 = rgb 212, metalness = 0)
  cCtx.fillStyle = '#eeeeea';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(212, 212, 212)';
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(0, 0, 0)';
  mCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(168, 168, 168)';
  bCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const cellW = size / cols;
  const cellH = size / rows;

  // Fine plaster/concrete micro-speckle across wall surfaces
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(90,92,96,0.08)';
    cCtx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = rand() > 0.5 ? 'rgba(182,182,182,0.35)' : 'rgba(154,154,154,0.35)';
    bCtx.fillRect(x, y, 2, 2);
  }

  for (let r = 0; r < rows; r++) {
    const yFloor = r * cellH;
    const slabShade = 228 + Math.floor(rand() * 20);
    cCtx.fillStyle = `rgba(${slabShade}, ${slabShade}, ${slabShade - 2}, 0.55)`;
    cCtx.fillRect(0, yFloor, size, cellH);

    // Subtle projecting horizontal floor ledge band & shadow line underneath
    const ledgeH = Math.max(4, cellH * 0.08);
    cCtx.fillStyle = 'rgba(255, 255, 252, 0.52)';
    cCtx.fillRect(0, yFloor, size, ledgeH * 0.65);
    cCtx.fillStyle = 'rgba(54, 62, 74, 0.2)';
    cCtx.fillRect(0, yFloor + ledgeH * 0.65, size, ledgeH * 0.7);
    bCtx.fillStyle = 'rgb(228, 228, 228)';
    bCtx.fillRect(0, yFloor, size, ledgeH * 0.75);

    const isGroundRow = r === rows - 1;
    const padX = cellW * (isGroundRow ? 0.13 : 0.21);
    const padY = cellH * (isGroundRow ? 0.14 : 0.18);
    const winW = Math.max(8, cellW - padX * 2);
    const winH = Math.max(8, cellH - padY * 2);

    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + padX;
      const wy = yFloor + padY;

      // Deeply recessed window frame reveal (AO shadow on top & sides)
      const framePad = Math.max(3, Math.min(7, cellW * 0.055));
      cCtx.fillStyle = 'rgba(42, 50, 62, 0.42)';
      cCtx.fillRect(wx - framePad, wy - framePad, winW + framePad * 2, winH + framePad * 1.4);
      bCtx.fillStyle = 'rgb(34, 34, 34)';
      bCtx.fillRect(wx - framePad, wy - framePad, winW + framePad * 2, winH + framePad * 1.4);
      rCtx.fillStyle = 'rgb(198, 198, 198)';
      rCtx.fillRect(wx - framePad, wy - framePad, winW + framePad * 2, winH + framePad * 1.4);

      // Subtle dark-metal window surround frame
      const metalPad = Math.max(2, framePad * 0.45);
      cCtx.fillStyle = '#384452';
      cCtx.fillRect(wx - metalPad, wy - metalPad, winW + metalPad * 2, winH + metalPad * 2);
      mCtx.fillStyle = 'rgb(185, 185, 185)'; // metal trim
      mCtx.fillRect(wx - metalPad, wy - metalPad, winW + metalPad * 2, winH + metalPad * 2);
      rCtx.fillStyle = 'rgb(74, 74, 74)'; // semi-gloss anodized metal
      rCtx.fillRect(wx - metalPad, wy - metalPad, winW + metalPad * 2, winH + metalPad * 2);

      // Varied interior window albedo & sky-reflection tint so grids never look stamped
      const v = rand();
      let paneColor;
      let emitColor = null;
      if (v > 0.84) {
        paneColor = '#b7d4e8'; // bright sky-mirroring pane
      } else if (v > 0.68) {
        paneColor = '#8aa8c2';
      } else if (v > 0.52) {
        paneColor = '#7d857d'; // warm sunlit blind tint
        emitColor = 'rgba(255, 224, 174, 0.28)';
      } else if (v > 0.34) {
        paneColor = '#5d7389';
      } else if (v > 0.16) {
        paneColor = '#46596d';
      } else {
        paneColor = '#8f7d68'; // warm cream interior curtain
        emitColor = 'rgba(255, 212, 150, 0.38)';
      }

      cCtx.fillStyle = paneColor;
      cCtx.fillRect(wx, wy, winW, winH);
      // Semi-gloss reflective glass PBR properties
      rCtx.fillStyle = v > 0.72 ? 'rgb(34, 34, 34)' : 'rgb(52, 52, 52)'; // roughness ~0.13–0.20
      rCtx.fillRect(wx, wy, winW, winH);
      mCtx.fillStyle = v > 0.6 ? 'rgb(180, 180, 180)' : 'rgb(142, 142, 142)'; // reflects coastal sky PMREM
      mCtx.fillRect(wx, wy, winW, winH);
      bCtx.fillStyle = 'rgb(20, 20, 20)'; // recessed glass depth
      bCtx.fillRect(wx, wy, winW, winH);

      if (emitColor) {
        eCtx.fillStyle = emitColor;
        eCtx.fillRect(wx, wy, winW, winH);
      }

      // Occasional horizontal Venetian blinds on upper half
      if (rand() > 0.62) {
        const blindH = winH * (0.28 + rand() * 0.35);
        cCtx.fillStyle = 'rgba(232, 226, 214, 0.42)';
        cCtx.fillRect(wx, wy, winW, blindH);
        cCtx.fillStyle = 'rgba(70, 74, 80, 0.22)';
        for (let by = wy + 4; by < wy + blindH; by += 5) {
          cCtx.fillRect(wx, by, winW, 1.5);
        }
      }

      // Vertical & optional horizontal metallic mullions
      cCtx.fillStyle = 'rgba(48, 58, 70, 0.72)';
      cCtx.fillRect(wx + winW * 0.5 - 1.5, wy, 3, winH);
      mCtx.fillStyle = 'rgb(200, 200, 200)';
      mCtx.fillRect(wx + winW * 0.5 - 1.5, wy, 3, winH);
      bCtx.fillStyle = 'rgb(120, 120, 120)';
      bCtx.fillRect(wx + winW * 0.5 - 1.5, wy, 3, winH);
      if (winH > 32) {
        cCtx.fillRect(wx, wy + winH * 0.58 - 1.2, winW, 2.4);
      }

      // Subtle diagonal daylight glint across pane
      cCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      cCtx.beginPath();
      cCtx.moveTo(wx, wy);
      cCtx.lineTo(wx + winW * 0.58, wy);
      cCtx.lineTo(wx + winW * 0.18, wy + winH);
      cCtx.lineTo(wx, wy + winH);
      cCtx.closePath();
      cCtx.fill();

      // Projecting concrete window sill + soft rain streak AO beneath sill
      const sillH = Math.max(4, cellH * 0.06);
      cCtx.fillStyle = 'rgba(255, 255, 252, 0.78)';
      cCtx.fillRect(wx - framePad - 2, wy + winH, winW + framePad * 2 + 4, sillH);
      cCtx.fillStyle = 'rgba(40, 46, 56, 0.22)';
      cCtx.fillRect(wx - framePad, wy + winH + sillH, winW + framePad * 2, sillH * 0.85);
      bCtx.fillStyle = 'rgb(248, 248, 248)';
      bCtx.fillRect(wx - framePad - 2, wy + winH, winW + framePad * 2 + 4, sillH);
      rCtx.fillStyle = 'rgb(206, 206, 206)';
      rCtx.fillRect(wx - framePad - 2, wy + winH, winW + framePad * 2 + 4, sillH);
      mCtx.fillStyle = 'rgb(0, 0, 0)';
      mCtx.fillRect(wx - framePad - 2, wy + winH, winW + framePad * 2 + 4, sillH);
    }
  }

  // Contact ambient occlusion darkening band along the ground base of every building
  const aoGrad = cCtx.createLinearGradient(0, size * 0.84, 0, size);
  aoGrad.addColorStop(0, 'rgba(22, 28, 38, 0)');
  aoGrad.addColorStop(1, 'rgba(22, 28, 38, 0.42)');
  cCtx.fillStyle = aoGrad;
  cCtx.fillRect(0, size * 0.84, size, size * 0.16);

  return {
    map: configureTex(cCan, true),
    roughnessMap: configureTex(rCan, false),
    metalnessMap: configureTex(mCan, false),
    bumpMap: configureTex(bCan, false),
    emissiveMap: configureTex(eCan, true),
  };
}

function createManholeMaps() {
  const size = 128;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  cCtx.clearRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  // Outer collar ring
  cCtx.fillStyle = '#3b3e42';
  cCtx.beginPath();
  cCtx.arc(cx, cy, 58, 0, Math.PI * 2);
  cCtx.fill();

  // Inner iron lid
  cCtx.fillStyle = '#4e5258';
  cCtx.beginPath();
  cCtx.arc(cx, cy, 48, 0, Math.PI * 2);
  cCtx.fill();

  // Concentric iron ribs
  cCtx.strokeStyle = '#33363b';
  cCtx.lineWidth = 3;
  bCtx.strokeStyle = 'rgb(210,210,210)';
  bCtx.lineWidth = 4;
  for (const r of [18, 32, 46]) {
    cCtx.beginPath();
    cCtx.arc(cx, cy, r, 0, Math.PI * 2);
    cCtx.stroke();
    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.stroke();
  }

  // Radial grip pattern
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    cCtx.beginPath();
    cCtx.moveTo(cx + Math.cos(ang) * 20, cy + Math.sin(ang) * 20);
    cCtx.lineTo(cx + Math.cos(ang) * 44, cy + Math.sin(ang) * 44);
    cCtx.stroke();
  }

  // Subtle AO fringe
  cCtx.strokeStyle = 'rgba(18, 22, 28, 0.55)';
  cCtx.lineWidth = 5;
  cCtx.beginPath();
  cCtx.arc(cx, cy, 58, 0, Math.PI * 2);
  cCtx.stroke();

  return {
    map: configureTex(cCan, true),
    bumpMap: configureTex(bCan, false),
  };
}

function createDrainGrateTexture() {
  const { canvas, ctx } = makeCanvas(128, 64);
  ctx.fillStyle = '#35393e';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#14171c';
  for (let x = 10; x < 118; x += 14) {
    ctx.fillRect(x, 8, 8, 48);
  }
  ctx.strokeStyle = '#575c63';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 60);
  return configureTex(canvas, true);
}

function createRadialAOTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(10, 16, 26, 0.44)');
  g.addColorStop(0.5, 'rgba(10, 16, 26, 0.2)');
  g.addColorStop(1, 'rgba(10, 16, 26, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return configureTex(canvas, true);
}

function createLinearAOTexture() {
  const { canvas, ctx } = makeCanvas(64, 64);
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(10, 16, 26, 0.34)');
  g.addColorStop(0.45, 'rgba(10, 16, 26, 0.14)');
  g.addColorStop(1, 'rgba(10, 16, 26, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return configureTex(canvas, true);
}

// =============================================================================
// Organic Merged Geometries (Trees, Shrubs, Balconies, Benches)
// =============================================================================

function prepareForMerge(geo, colorFn = null) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const count = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (colorFn) {
    const colors = new Float32Array(count * 3);
    const pos = g.attributes.position;
    const nrm = g.attributes.normal;
    for (let i = 0; i < count; i++) {
      const [r, gr, b] = colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), nrm.getY(i));
      colors[i * 3] = r;
      colors[i * 3 + 1] = gr;
      colors[i * 3 + 2] = b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return g;
}

function createOrganicCanopyGeometry() {
  const rand = mulberry32(707);
  // 7 overlapping sculpted organic clusters forming a lush layered coastal tree crown
  const lobes = [
    { x: 0, y: 0.42, z: 0, r: 1.24, sy: 0.92 },
    { x: 0.95, y: 0.02, z: 0.35, r: 0.96, sy: 0.85 },
    { x: -0.92, y: 0.08, z: 0.42, r: 0.98, sy: 0.88 },
    { x: 0.42, y: -0.05, z: -0.96, r: 0.94, sy: 0.84 },
    { x: -0.58, y: 0.14, z: -0.82, r: 0.92, sy: 0.88 },
    { x: 0.1, y: 1.05, z: 0.12, r: 0.88, sy: 0.78 },
    { x: -0.08, y: -0.34, z: 0.16, r: 0.95, sy: 0.7 },
  ];

  const parts = [];
  for (const l of lobes) {
    const raw = new THREE.SphereGeometry(l.r, 11, 8);
    const pos = raw.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      // Gentle organic lumpiness without jagged low-poly facets
      const bump =
        1.0 +
        0.11 * Math.sin(vx * 3.1 + l.x * 2.0) * Math.cos(vz * 2.9 + l.z * 2.0) +
        0.07 * Math.sin(vy * 4.2 + rand() * 0.02);
      pos.setXYZ(i, vx * bump + l.x, vy * l.sy * bump + l.y, vz * bump + l.z);
    }
    raw.computeVertexNormals();
    parts.push(
      prepareForMerge(raw, (x, y, z, ny) => {
        // Baked vertical & radial canopy ambient occlusion (dark lush interior, sunlit crown top)
        const h = THREE.MathUtils.clamp((y + 1.15) / 2.9, 0, 1);
        const rad = THREE.MathUtils.clamp(Math.hypot(x, z) / 1.9, 0, 1);
        const topLift = THREE.MathUtils.clamp(ny * 0.5 + 0.5, 0, 1);
        const ao = 0.56 + h * 0.34 + topLift * 0.16 + rad * 0.06;
        return [ao * 1.02, ao * 1.04, ao * 0.92];
      })
    );
    raw.dispose();
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function createShrubGeometry() {
  const lobes = [
    { x: 0, y: 0.32, z: 0, r: 0.42, sx: 1.35, sy: 0.78, sz: 1.1 },
    { x: -0.45, y: 0.25, z: 0.06, r: 0.34, sx: 1.15, sy: 0.72, sz: 0.95 },
    { x: 0.46, y: 0.26, z: -0.05, r: 0.35, sx: 1.15, sy: 0.74, sz: 0.95 },
    { x: 0.08, y: 0.46, z: 0.08, r: 0.29, sx: 1.18, sy: 0.68, sz: 0.95 },
  ];
  const parts = [];
  for (const l of lobes) {
    const raw = new THREE.SphereGeometry(l.r, 9, 7);
    const pos = raw.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const wobble = 1 + 0.09 * Math.sin(vx * 5.2 + l.x) * Math.cos(vz * 5.1 + l.z);
      pos.setXYZ(i, vx * l.sx * wobble + l.x, vy * l.sy * wobble + l.y, vz * l.sz * wobble + l.z);
    }
    raw.computeVertexNormals();
    parts.push(
      prepareForMerge(raw, (_x, y, _z, ny) => {
        const h = THREE.MathUtils.clamp(y / 0.72, 0, 1);
        const ao = 0.58 + h * 0.36 + (ny * 0.5 + 0.5) * 0.14;
        return [ao, ao * 1.03, ao * 0.94];
      })
    );
    raw.dispose();
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function createTaperedTrunkGeometry() {
  // Slightly tapered curved trunk with subtle root flare at base
  const geo = new THREE.CylinderGeometry(0.11, 0.25, 2.55, 9, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = (y + 1.275) / 2.55; // 0 bottom .. 1 top
    // Organic root flare near bottom
    if (t < 0.22) {
      const flare = 1 + Math.pow(1 - t / 0.22, 2) * 0.38;
      x *= flare;
      z *= flare;
    }
    // Gentle natural lean curve
    const sway = Math.sin(t * Math.PI) * 0.08;
    pos.setXYZ(i, x + sway, y, z + sway * 0.45);
  }
  geo.computeVertexNormals();
  return geo;
}

function createBalconyGeometry() {
  // Concrete slab + slender front glass/metal railing top + side rails (projects along +Z)
  const parts = [];
  const slab = new THREE.BoxGeometry(2.6, 0.16, 1.05);
  slab.translate(0, 0, 0.525);
  parts.push(prepareForMerge(slab));
  slab.dispose();

  const frontRail = new THREE.BoxGeometry(2.6, 0.09, 0.09);
  frontRail.translate(0, 0.72, 1.0);
  parts.push(prepareForMerge(frontRail));
  frontRail.dispose();

  const frontBar = new THREE.BoxGeometry(2.44, 0.46, 0.04);
  frontBar.translate(0, 0.36, 1.0);
  parts.push(prepareForMerge(frontBar));
  frontBar.dispose();

  for (const sx of [-1.24, 1.24]) {
    const post = new THREE.BoxGeometry(0.08, 0.72, 0.08);
    post.translate(sx, 0.36, 1.0);
    parts.push(prepareForMerge(post));
    post.dispose();

    const sideRail = new THREE.BoxGeometry(0.07, 0.08, 1.02);
    sideRail.translate(sx, 0.72, 0.51);
    parts.push(prepareForMerge(sideRail));
    sideRail.dispose();
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createBenchGeometry() {
  // Chamfered warm-wood park bench (seat slats + angled backrest + side leg frames)
  const woodParts = [];
  for (let s = 0; s < 3; s++) {
    const slat = new THREE.BoxGeometry(1.85, 0.06, 0.14);
    slat.translate(0, 0.46, -0.17 + s * 0.17);
    woodParts.push(prepareForMerge(slat));
    slat.dispose();
  }
  const backTop = new THREE.BoxGeometry(1.85, 0.14, 0.06);
  backTop.rotateX(-0.18);
  backTop.translate(0, 0.78, -0.26);
  woodParts.push(prepareForMerge(backTop));
  backTop.dispose();

  const backLow = new THREE.BoxGeometry(1.85, 0.13, 0.06);
  backLow.rotateX(-0.18);
  backLow.translate(0, 0.61, -0.22);
  woodParts.push(prepareForMerge(backLow));
  backLow.dispose();

  const woodGeo = mergeGeometries(woodParts, false);
  for (const p of woodParts) p.dispose();

  const metalParts = [];
  for (const sx of [-0.74, 0.74]) {
    const legF = new THREE.BoxGeometry(0.08, 0.46, 0.08);
    legF.translate(sx, 0.23, 0.18);
    metalParts.push(prepareForMerge(legF));
    legF.dispose();

    const legB = new THREE.BoxGeometry(0.08, 0.86, 0.08);
    legB.translate(sx, 0.43, -0.2);
    metalParts.push(prepareForMerge(legB));
    legB.dispose();

    const brace = new THREE.BoxGeometry(0.08, 0.07, 0.44);
    brace.translate(sx, 0.42, -0.01);
    metalParts.push(prepareForMerge(brace));
    brace.dispose();
  }
  const metalGeo = mergeGeometries(metalParts, false);
  for (const p of metalParts) p.dispose();

  return { woodGeo, metalGeo };
}

function attachWindSway(material, windUniform, amplitude = 0.095) {
  material.customProgramCacheKey = () => `foliage-wind-${amplitude}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform.uWindTime;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform float uWindTime;
      `
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      float windPhase = uWindTime * 1.45;
      #ifdef USE_INSTANCING
        windPhase += instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.29;
      #endif
      float swayH = clamp((transformed.y + 0.9) / 2.2, 0.0, 1.0);
      float swayAmp = swayH * swayH * ${amplitude.toFixed(4)};
      transformed.x += sin(windPhase + transformed.y * 0.72) * swayAmp;
      transformed.z += cos(windPhase * 0.83 + transformed.x * 0.65) * swayAmp * 0.75;
      `
    );
  };
}

// =============================================================================
// Coastal Palm Trees, Sleek Sports Cars & Dusk Glow Decals
// =============================================================================

function createPalmBarkMaps() {
  const size = 128;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);
  const rand = mulberry32(612);

  cCtx.fillStyle = '#6c5848';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    const shade = 68 + Math.floor(rand() * 28);
    cCtx.fillStyle = `rgb(${shade + 22}, ${shade + 8}, ${shade - 4})`;
    cCtx.fillRect(0, y, size, 4);
    cCtx.fillStyle = `rgba(38, 28, 20, 0.55)`;
    cCtx.fillRect(0, y + 4, size, 3);
    bCtx.fillStyle = 'rgb(190,190,190)';
    bCtx.fillRect(0, y, size, 4);
    bCtx.fillStyle = 'rgb(76,76,76)';
    bCtx.fillRect(0, y + 4, size, 3);
  }
  return {
    map: configureTex(cCan, true, 1, 5),
    bumpMap: configureTex(bCan, false, 1, 5),
  };
}

function createPalmTrunkGeometry() {
  const height = 10.6;
  const segsY = 14;
  const radSegs = 8;
  const geo = new THREE.CylinderGeometry(0.14, 0.34, height, radSegs, segsY);
  geo.translate(0, height / 2, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / height;
    // Gentle organic California coastal palm curve + subtle bark rings
    const bendX = Math.sin(t * Math.PI * 0.65) * 0.58;
    const bendZ = t * t * 0.28;
    const flare = t < 0.1 ? 1 + (0.1 - t) * 2.2 : 1;
    const ring = 1 + Math.sin(y * 9.5) * 0.04;
    pos.setX(i, pos.getX(i) * flare * ring + bendX);
    pos.setZ(i, pos.getZ(i) * flare * ring + bendZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPalmCrownGeometry() {
  const parts = [];
  const frondCount = 11;
  const colorA = new THREE.Color(0x3a6435);
  const colorB = new THREE.Color(0x1f3a20);

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.14;
    const tier = f % 3 === 0 ? 0.28 : f % 3 === 1 ? 0.0 : -0.24;
    const len = 3.1 + (f % 2) * 0.45;
    const segs = 7;

    const verts = [];
    const colors = [];
    const indices = [];

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const dist = t * len;
      const arch = Math.sin(t * Math.PI * 0.85) * (0.95 + tier) - t * t * (1.28 - tier * 0.4);
      const halfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.46;
      const droop = halfW * 0.34;
      const col = new THREE.Color().lerpColors(colorB, colorA, 0.35 + t * 0.65);

      // Left edge, center spine, right edge (V-profile arched feathery frond)
      verts.push(-halfW, arch - droop, dist);
      verts.push(0, arch + 0.05, dist);
      verts.push(halfW, arch - droop, dist);

      for (let k = 0; k < 3; k++) colors.push(col.r, col.g, col.b);

      if (s < segs) {
        const b = s * 3;
        indices.push(b, b + 3, b + 1, b + 1, b + 3, b + 4);
        indices.push(b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
      }
    }

    const frondGeo = new THREE.BufferGeometry();
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    frondGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    frondGeo.setIndex(indices);
    frondGeo.rotateY(yaw);
    // Offset crown apex to match tip of curved palm trunk (x=0.52, z=0.28)
    frondGeo.translate(0.52, 0, 0.28);
    frondGeo.computeVertexNormals();
    parts.push(frondGeo);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createSportsCarBodyGeometry() {
  const parts = [];
  const addBox = (w, h, d, x, y, z, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    parts.push(prepareForMerge(g));
  };

  // Low-slung supercar chassis (+Z is front of car)
  addBox(1.88, 0.42, 4.35, 0, 0.48, 0);
  // Sloped front hood wedge
  addBox(1.78, 0.24, 1.35, 0, 0.65, 1.38, 0.14);
  // Rear muscular haunches/deck
  addBox(1.92, 0.3, 1.4, 0, 0.72, -1.32, -0.05);
  // Cabin roofline shell
  addBox(1.48, 0.4, 1.62, 0, 1.0, -0.18);
  // Subtle low rear wing / ducktail spoiler
  addBox(1.84, 0.08, 0.28, 0, 0.94, -2.02);
  addBox(0.08, 0.14, 0.22, -0.7, 0.85, -1.96);
  addBox(0.08, 0.14, 0.22, 0.7, 0.85, -1.96);
  // Front splitter lip
  addBox(1.86, 0.09, 0.32, 0, 0.26, 2.08);
  // Rear diffuser
  addBox(1.76, 0.16, 0.22, 0, 0.3, -2.08);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createSportsCarGlassGeometry() {
  const parts = [];
  const addBox = (w, h, d, x, y, z, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    parts.push(prepareForMerge(g));
  };
  // Raked windshield
  addBox(1.38, 0.42, 0.06, 0, 0.92, 0.76, -0.78);
  // Fastback rear glass
  addBox(1.34, 0.36, 0.06, 0, 0.96, -1.04, 0.95);
  // Side windows
  addBox(1.52, 0.28, 1.38, 0, 0.97, -0.18);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createSportsCarWheelsGeometry() {
  const parts = [];
  const positions = [
    [-0.92, 0.33, 1.35],
    [0.92, 0.33, 1.35],
    [-0.95, 0.35, -1.32],
    [0.95, 0.35, -1.32],
  ];
  for (const [x, y, z] of positions) {
    const r = z < 0 ? 0.35 : 0.33;
    const g = new THREE.CylinderGeometry(r, r, 0.28, 14);
    g.rotateZ(Math.PI / 2);
    g.translate(x, y, z);
    parts.push(prepareForMerge(g));
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createGlowPoolTexture(innerRgba, midRgba) {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.45, midRgba);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return configureTex(canvas, true);
}

function createVehicleBodyMaps() {
  const size = 256;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);
  const rand = mulberry32(701);

  // Neutral metallic flake clearcoat base (multiplied cleanly by InstancedMesh car colors)
  cCtx.fillStyle = '#f8f9fb';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(48, 48, 48)'; // glossy clearcoat ~0.19 roughness
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(198, 198, 198)'; // metallic automotive flake ~0.78
  mCtx.fillRect(0, 0, size, size);

  // Subtle metallic micro-flake sparkle across paintwork
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const hi = rand() > 0.5;
    cCtx.fillStyle = hi ? 'rgba(255,255,255,0.16)' : 'rgba(210,214,220,0.14)';
    cCtx.fillRect(x, y, 1, 1);
    rCtx.fillStyle = hi ? 'rgba(34,34,34,0.4)' : 'rgba(66,66,66,0.4)';
    rCtx.fillRect(x, y, 1, 1);
    mCtx.fillStyle = hi ? 'rgba(228,228,228,0.45)' : 'rgba(168,168,168,0.45)';
    mCtx.fillRect(x, y, 1, 1);
  }

  // Subtle panel gaps / door & hood seam lines (matte dark crevices)
  cCtx.strokeStyle = 'rgba(70, 74, 82, 0.28)';
  rCtx.strokeStyle = 'rgb(185, 185, 185)';
  mCtx.strokeStyle = 'rgb(42, 42, 42)';
  cCtx.lineWidth = 2;
  rCtx.lineWidth = 2.5;
  mCtx.lineWidth = 2.5;
  for (const pos of [64, 128, 192]) {
    cCtx.beginPath();
    rCtx.beginPath();
    mCtx.beginPath();
    cCtx.moveTo(0, pos);
    cCtx.lineTo(size, pos);
    rCtx.moveTo(0, pos);
    rCtx.lineTo(size, pos);
    mCtx.moveTo(0, pos);
    mCtx.lineTo(size, pos);
    cCtx.stroke();
    rCtx.stroke();
    mCtx.stroke();
  }

  return {
    map: configureTex(cCan, true),
    roughnessMap: configureTex(rCan, false),
    metalnessMap: configureTex(mCan, false),
  };
}

function createVehicleGlassMaps() {
  const size = 128;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);

  const g = cCtx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#101826');
  g.addColorStop(0.42, '#24344d');
  g.addColorStop(0.55, '#465e7e');
  g.addColorStop(0.68, '#1b2638');
  g.addColorStop(1, '#0e141f');
  cCtx.fillStyle = g;
  cCtx.fillRect(0, 0, size, size);

  // Mirror-smooth privacy glass (~0.06–0.12 roughness, ~0.88–0.96 metalness)
  rCtx.fillStyle = 'rgb(20, 20, 20)';
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(232, 232, 232)';
  mCtx.fillRect(0, 0, size, size);

  // Subtle dark rubber weather-stripping border
  cCtx.strokeStyle = '#0c0f14';
  rCtx.strokeStyle = 'rgb(190, 190, 190)';
  mCtx.strokeStyle = 'rgb(24, 24, 24)';
  cCtx.lineWidth = 6;
  rCtx.lineWidth = 6;
  mCtx.lineWidth = 6;
  cCtx.strokeRect(3, 3, size - 6, size - 6);
  rCtx.strokeRect(3, 3, size - 6, size - 6);
  mCtx.strokeRect(3, 3, size - 6, size - 6);

  return {
    map: configureTex(cCan, true),
    roughnessMap: configureTex(rCan, false),
    metalnessMap: configureTex(mCan, false),
  };
}

function createWheelMaps() {
  const size = 128;
  const cx = size / 2;
  const cy = size / 2;
  const { canvas: cCan, ctx: cCtx } = makeCanvas(size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size);
  const { canvas: mCan, ctx: mCtx } = makeCanvas(size);

  // Matte vulcanized tire rubber outer field
  cCtx.fillStyle = '#181b21';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(214, 214, 214)'; // ~0.84 matte rubber
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(12, 12, 12)';
  mCtx.fillRect(0, 0, size, size);

  // Machined brushed alloy rim & 5-spoke metallic star
  cCtx.fillStyle = '#cfd5df';
  rCtx.fillStyle = 'rgb(58, 58, 58)'; // ~0.23 brushed alloy
  mCtx.fillStyle = 'rgb(232, 232, 232)'; // ~0.91 bare metal
  cCtx.beginPath();
  rCtx.beginPath();
  mCtx.beginPath();
  cCtx.arc(cx, cy, 34, 0, Math.PI * 2);
  rCtx.arc(cx, cy, 34, 0, Math.PI * 2);
  mCtx.arc(cx, cy, 34, 0, Math.PI * 2);
  cCtx.fill();
  rCtx.fill();
  mCtx.fill();

  // Dark inner brake void behind alloy spokes
  cCtx.fillStyle = '#252a33';
  rCtx.fillStyle = 'rgb(145, 145, 145)';
  mCtx.fillStyle = 'rgb(75, 75, 75)';
  cCtx.beginPath();
  rCtx.beginPath();
  mCtx.beginPath();
  cCtx.arc(cx, cy, 26, 0, Math.PI * 2);
  rCtx.arc(cx, cy, 26, 0, Math.PI * 2);
  mCtx.arc(cx, cy, 26, 0, Math.PI * 2);
  cCtx.fill();
  rCtx.fill();
  mCtx.fill();

  // 5 sporty alloy spokes
  cCtx.save();
  rCtx.save();
  mCtx.save();
  cCtx.translate(cx, cy);
  rCtx.translate(cx, cy);
  mCtx.translate(cx, cy);
  cCtx.fillStyle = '#dce2ec';
  rCtx.fillStyle = 'rgb(48, 48, 48)';
  mCtx.fillStyle = 'rgb(240, 240, 240)';
  for (let i = 0; i < 5; i++) {
    cCtx.rotate((Math.PI * 2) / 5);
    rCtx.rotate((Math.PI * 2) / 5);
    mCtx.rotate((Math.PI * 2) / 5);
    cCtx.fillRect(-4, -29, 8, 29);
    rCtx.fillRect(-4, -29, 8, 29);
    mCtx.fillRect(-4, -29, 8, 29);
  }
  cCtx.restore();
  rCtx.restore();
  mCtx.restore();

  return {
    map: configureTex(cCan, true),
    roughnessMap: configureTex(rCan, false),
    metalnessMap: configureTex(mCan, false),
  };
}

// =============================================================================
// Sky Dome Shader (Coastal Sunset / Twilight w/ Wispy Backlit Clouds)
// =============================================================================

function createSkyDome(sunDirection, horizonColorHex = 0x8f7476) {
  const skyGeo = new THREE.SphereGeometry(760, 36, 22);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x1f2d45) },
      uMidColor: { value: new THREE.Color(0x4c5875) },
      uHorizonColor: { value: new THREE.Color(horizonColorHex) },
      uSunWarmColor: { value: new THREE.Color(0xf6a972) },
      uSunPeakColor: { value: new THREE.Color(0xffd7a3) },
      uSunDir: { value: sunDirection.clone().normalize() },
      uTime: { value: 0 },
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
      uniform vec3 uSunPeakColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Coastal dusk gradient: deep slate zenith -> twilight violet mid -> warm rose-apricot horizon
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.2, h));
        col = mix(col, uTopColor, smoothstep(0.18, 0.72, h));

        // Warm peach-amber sunset band sweeping low around the sun azimuth
        vec2 horiz = dir.xz;
        float horizLen = length(horiz);
        vec2 sunHorizDir = normalize(uSunDir.xz);
        float sunAzimuth = horizLen > 0.001 ? pow(max(dot(horiz / horizLen, sunHorizDir), 0.0), 1.6) : 0.0;
        float hazeBand = pow(1.0 - h, 5.2);
        col = mix(col, mix(uHorizonColor, uSunWarmColor, 0.3 + sunAzimuth * 0.62), hazeBand * 0.78);

        // Low golden sunset halo & crisp fading sun disc
        float sunDot = max(dot(dir, uSunDir), 0.0);
        float halo = pow(sunDot, 5.0) * 0.28 + pow(sunDot, 26.0) * 0.4;
        float disc = smoothstep(0.9968, 0.9992, sunDot) * 0.9;
        col += uSunPeakColor * (halo + disc) * smoothstep(0.0, 0.04, h + 0.02);

        // Dramatic wispy backlit stratocumulus dusk clouds visible down the palm boulevard
        if (dir.y > 0.01) {
          vec2 cloudUV = dir.xz / (dir.y + 0.24) * 1.15 + vec2(uTime * 0.004, 0.0);
          float c1 = fbm(cloudUV * vec2(1.15, 0.9));
          float c2 = fbm(cloudUV * 2.3 + vec2(3.7, -1.9));
          float density = smoothstep(0.38, 0.69, c1 * 0.76 + c2 * 0.32);
          float horizonFade = smoothstep(0.01, 0.08, h) * (1.0 - smoothstep(0.7, 0.96, h));
          vec3 cloudShadow = vec3(0.18, 0.19, 0.3);
          vec3 cloudLit = mix(vec3(0.78, 0.5, 0.48), vec3(1.0, 0.68, 0.46), sunAzimuth * 0.75 + pow(sunDot, 3.0) * 0.45);
          float litMask = smoothstep(0.28, 0.76, c2) * (0.3 + sunAzimuth * 0.7);
          vec3 cloudCol = mix(cloudShadow, cloudLit, litMask);
          col = mix(col, cloudCol, density * horizonFade * 0.85);
        }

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

// =============================================================================
// Instancing & Physics Helpers (physics colliders kept identical to original)
// =============================================================================

function buildInstanced(geometry, material, transforms, colors, options = {}) {
  const count = transforms.length;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = options.castShadow ?? false;
  mesh.receiveShadow = options.receiveShadow ?? false;
  mesh.frustumCulled = false;
  if (options.renderOrder !== undefined) mesh.renderOrder = options.renderOrder;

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
  const windUniform = { uWindTime: { value: 0 } };
  const cityGroup = new THREE.Group();
  cityGroup.name = 'SunnyBayCity';
  scene.add(cityGroup);

  const track = (...items) => {
    for (const item of items) {
      if (item) disposables.push(item);
    }
  };

  // Sky dome
  const sky = createSkyDome(sunDirection, horizonColorHex);
  cityGroup.add(sky.mesh);
  track(sky.geo, sky.mat);

  // Asphalt ground base plane (960m apron dissolves cleanly into horizon fog) + physics collider
  const groundSize = 960;
  const physicsGroundSize = 520;
  const asphaltMaps = createAsphaltMaps(112);
  const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: asphaltMaps.map,
    roughnessMap: asphaltMaps.roughnessMap,
    metalnessMap: asphaltMaps.metalnessMap,
    bumpMap: asphaltMaps.bumpMap,
    bumpScale: 0.055,
    roughness: 1.0,
    metalness: 1.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.position.y = 0;
  cityGroup.add(groundMesh);
  track(groundGeo, groundMat, asphaltMaps.map, asphaltMaps.roughnessMap, asphaltMaps.metalnessMap, asphaltMaps.bumpMap);

  addStaticBoxCollider(world, RAPIER, 0, -0.5, 0, physicsGroundSize, 1, physicsGroundSize);

  const roadCoord = (i) => -HALF_SPAN + ROAD_WIDTH / 2 + i * CELL_PITCH;
  const blockCoord = (i) => -HALF_SPAN + ROAD_WIDTH + BLOCK_TOTAL / 2 + i * CELL_PITCH;

  // Road markings, manholes, and curb storm-drain grates
  const yellowMarks = [];
  const whiteMarks = [];
  const manholes = [];
  const drainGrates = [];

  for (let r = 0; r <= BLOCKS; r++) {
    const rc = roadCoord(r);
    for (let seg = 0; seg < BLOCKS; seg++) {
      const segCenter = blockCoord(seg);
      for (const offset of [-6.8, 0, 6.8]) {
        yellowMarks.push({ x: segCenter + offset, y: 0.025, z: rc, sx: 3.4, sy: 1, sz: 0.24 });
        yellowMarks.push({ x: rc, y: 0.025, z: segCenter + offset, sx: 0.24, sy: 1, sz: 3.4 });
      }
      // Occasional cast-iron manhole covers offset in travel lanes
      if (seg % 2 === 0 && r > 0 && r < BLOCKS) {
        manholes.push({ x: rc + 2.6, y: 0.028, z: segCenter - 2.0, sx: 1, sy: 1, sz: 1 });
      }
      if (seg % 2 === 1 && r > 0 && r < BLOCKS) {
        manholes.push({ x: segCenter + 3.0, y: 0.028, z: rc - 2.5, sx: 1, sy: 1, sz: 1 });
      }
    }
  }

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

      if (hasNorth) {
        const z = cz - ROAD_WIDTH / 2 - 1.5;
        for (let s = 0; s < stripeCount; s++) {
          whiteMarks.push({ x: cx - stripeSpan / 2 + s * stripeStep, y: 0.026, z, sx: 0.72, sy: 1, sz: 2.2 });
        }
        whiteMarks.push({ x: cx + 2.8, y: 0.026, z: z - 1.9, sx: 4.8, sy: 1, sz: 0.36 });
      }
      if (hasSouth) {
        const z = cz + ROAD_WIDTH / 2 + 1.5;
        for (let s = 0; s < stripeCount; s++) {
          whiteMarks.push({ x: cx - stripeSpan / 2 + s * stripeStep, y: 0.026, z, sx: 0.72, sy: 1, sz: 2.2 });
        }
        whiteMarks.push({ x: cx - 2.8, y: 0.026, z: z + 1.9, sx: 4.8, sy: 1, sz: 0.36 });
      }
      if (hasWest) {
        const x = cx - ROAD_WIDTH / 2 - 1.5;
        for (let s = 0; s < stripeCount; s++) {
          whiteMarks.push({ x, y: 0.026, z: cz - stripeSpan / 2 + s * stripeStep, sx: 2.2, sy: 1, sz: 0.72 });
        }
        whiteMarks.push({ x: x - 1.9, y: 0.026, z: cz - 2.8, sx: 0.36, sy: 1, sz: 4.8 });
      }
      if (hasEast) {
        const x = cx + ROAD_WIDTH / 2 + 1.5;
        for (let s = 0; s < stripeCount; s++) {
          whiteMarks.push({ x, y: 0.026, z: cz - stripeSpan / 2 + s * stripeStep, sx: 2.2, sy: 1, sz: 0.72 });
        }
        whiteMarks.push({ x: x + 1.9, y: 0.026, z: cz + 2.8, sx: 0.36, sy: 1, sz: 4.8 });
      }

      // Curb storm-drain grates hugging the gutter near interior intersections
      if (hasNorth && hasSouth && hasWest && hasEast) {
        drainGrates.push({ x: cx + ROAD_WIDTH / 2 - 0.55, y: 0.024, z: cz - ROAD_WIDTH / 2 - 2.4, ry: Math.PI / 2 });
        drainGrates.push({ x: cx - ROAD_WIDTH / 2 + 0.55, y: 0.024, z: cz + ROAD_WIDTH / 2 + 2.4, ry: Math.PI / 2 });
      }
    }
  }

  const markPlaneGeo = new THREE.PlaneGeometry(1, 1);
  markPlaneGeo.rotateX(-Math.PI / 2);

  const yellowPaintTex = createWornPaintTexture('#f6c94d', 801);
  const whitePaintTex = createWornPaintTexture('#f5f1e8', 802);
  const yellowMat = new THREE.MeshStandardMaterial({
    map: yellowPaintTex,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    map: whitePaintTex,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  cityGroup.add(buildInstanced(markPlaneGeo, yellowMat, yellowMarks, null, { receiveShadow: true }));
  cityGroup.add(buildInstanced(markPlaneGeo, whiteMat, whiteMarks, null, { receiveShadow: true }));
  track(markPlaneGeo, yellowMat, whiteMat, yellowPaintTex, whitePaintTex);

  // Manhole & curb storm-drain decal meshes
  const manholeMaps = createManholeMaps();
  const manholeGeo = new THREE.PlaneGeometry(0.95, 0.95);
  manholeGeo.rotateX(-Math.PI / 2);
  const manholeMat = new THREE.MeshStandardMaterial({
    map: manholeMaps.map,
    bumpMap: manholeMaps.bumpMap,
    bumpScale: 0.04,
    transparent: true,
    roughness: 0.55,
    metalness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  cityGroup.add(buildInstanced(manholeGeo, manholeMat, manholes, null, { receiveShadow: true }));
  track(manholeGeo, manholeMat, manholeMaps.map, manholeMaps.bumpMap);

  const drainTex = createDrainGrateTexture();
  const drainGeo = new THREE.PlaneGeometry(1.15, 0.58);
  drainGeo.rotateX(-Math.PI / 2);
  const drainMat = new THREE.MeshStandardMaterial({
    map: drainTex,
    roughness: 0.52,
    metalness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  cityGroup.add(buildInstanced(drainGeo, drainMat, drainGrates, null, { receiveShadow: true }));
  track(drainGeo, drainMat, drainTex);

  // Collectors for all instanced geometry pools
  const sidewalkBaseTransforms = [];
  const sidewalkTopTransforms = [];
  const parkLawns = [];
  const parkPaths = [];
  const fountainRims = [];
  const fountainWaters = [];
  const fountainJets = [];

  const lowBuildingsA = [];
  const lowColorsA = [];
  const lowBuildingsB = [];
  const lowColorsB = [];
  const midBuildings = [];
  const midColors = [];
  const tallBuildings = [];
  const tallColors = [];

  const basePlinths = [];
  const corniceBands = [];
  const balconies = [];
  const balconyColors = [];
  const facadeACUnits = [];
  const roofParapets = [];
  const roofParapetColors = [];
  const roofUnits = [];
  const roofUnitColors = [];

  const lampPoles = [];
  const lampArms = [];
  const lampBulbs = [];
  const lampPools = [];
  const lampHalos = [];

  const treeTrunks = [];
  const treeCanopies = [];
  const treeColors = [];
  const palmTrunks = [];
  const palmCrowns = [];

  const planterBoxes = [];
  const planterSoils = [];
  const shrubTransforms = [];
  const shrubColors = [];

  const benchTransforms = [];

  const radialAODecals = [];
  const linearAODecals = [];

  let totalBuildingColliders = 0;

  const pushLinearBaseAO = (cx, cz, w, d) => {
    const aoW = 0.72;
    const y = SIDEWALK_HEIGHT + 0.008;
    // South (+Z): gradient dark at top (-Z local) -> transparent (+Z local)
    linearAODecals.push({ x: cx, y, z: cz + d / 2 + aoW / 2 - 0.05, ry: 0, sx: w + 0.9, sy: 1, sz: aoW });
    // North (-Z)
    linearAODecals.push({ x: cx, y, z: cz - d / 2 - aoW / 2 + 0.05, ry: Math.PI, sx: w + 0.9, sy: 1, sz: aoW });
    // East (+X)
    linearAODecals.push({ x: cx + w / 2 + aoW / 2 - 0.05, y, z: cz, ry: Math.PI / 2, sx: d + 0.9, sy: 1, sz: aoW });
    // West (-X)
    linearAODecals.push({ x: cx - w / 2 - aoW / 2 + 0.05, y, z: cz, ry: -Math.PI / 2, sx: d + 0.9, sy: 1, sz: aoW });
  };

  const pushBuilding = (cx, cz, w, h, d, colorHex, addCrown = true) => {
    const cy = SIDEWALK_HEIGHT + h / 2;
    const t = { x: cx, y: cy, z: cz, sx: w, sy: h, sz: d };

    if (h < 15) {
      if (rand() > 0.5) {
        lowBuildingsA.push(t);
        lowColorsA.push(colorHex);
      } else {
        lowBuildingsB.push(t);
        lowColorsB.push(colorHex);
      }
    } else if (h < 28) {
      midBuildings.push(t);
      midColors.push(colorHex);
    } else {
      tallBuildings.push(t);
      tallColors.push(colorHex);
    }

    // Matching exact static physics collider (identical to original)
    addStaticBoxCollider(world, RAPIER, cx, cy, cz, w, h, d);
    totalBuildingColliders++;

    // Ground-floor stone base plinth trim + sidewalk ambient occlusion halo
    basePlinths.push({
      x: cx,
      y: SIDEWALK_HEIGHT + 0.34,
      z: cz,
      sx: w + 0.28,
      sy: 0.68,
      sz: d + 0.28,
    });
    pushLinearBaseAO(cx, cz, w + 0.22, d + 0.22);

    // Mid-height architectural ledge/cornice band on mid- and tall-rises
    if (h >= 16) {
      const bandY = SIDEWALK_HEIGHT + Math.round(h * 0.35);
      corniceBands.push({
        x: cx,
        y: bandY,
        z: cz,
        sx: w + 0.44,
        sy: 0.38,
        sz: d + 0.44,
      });
    }
    if (h >= 30) {
      const bandY2 = SIDEWALK_HEIGHT + Math.round(h * 0.68);
      corniceBands.push({
        x: cx,
        y: bandY2,
        z: cz,
        sx: w + 0.42,
        sy: 0.36,
        sz: d + 0.42,
      });
    }

    // Balconies & compact facade AC boxes on select outward sides
    if (h >= 9 && h <= 34 && w >= 7 && d >= 7) {
      const balColor = rand() > 0.5 ? 0xebe6dc : 0xd0d6de;
      const floors = Math.min(4, Math.floor((h - 4) / 3.8));
      const faceChoice = rand();
      for (let f = 0; f < floors; f++) {
        if (rand() < 0.32) continue;
        const fy = SIDEWALK_HEIGHT + 4.0 + f * 3.8;
        if (faceChoice < 0.45) {
          // South (+Z) or North (-Z)
          const sign = faceChoice < 0.22 ? 1 : -1;
          balconies.push({
            x: cx + (rand() - 0.5) * Math.max(0, w - 4.2),
            y: fy,
            z: cz + sign * (d / 2),
            ry: sign > 0 ? 0 : Math.PI,
            sx: 1,
            sy: 1,
            sz: 1,
          });
          balconyColors.push(balColor);
        } else if (faceChoice < 0.8) {
          // East (+X) or West (-X)
          const sign = faceChoice < 0.62 ? 1 : -1;
          balconies.push({
            x: cx + sign * (w / 2),
            y: fy,
            z: cz + (rand() - 0.5) * Math.max(0, d - 4.2),
            ry: sign > 0 ? Math.PI / 2 : -Math.PI / 2,
            sx: 1,
            sy: 1,
            sz: 1,
          });
          balconyColors.push(balColor);
        }
      }
      // Small wall-mounted AC condenser box near lower-mid edge
      if (rand() > 0.35) {
        const acSide = rand() > 0.5 ? 1 : -1;
        facadeACUnits.push({
          x: cx + acSide * (w / 2 + 0.16),
          y: SIDEWALK_HEIGHT + 4.2 + rand() * Math.min(6, h - 6),
          z: cz + (rand() - 0.5) * Math.max(1, d - 3.0),
          sx: 0.36,
          sy: 0.52,
          sz: 0.78,
        });
      }
    }

    if (addCrown) {
      const capColor = ROOF_COLORS[Math.floor(rand() * ROOF_COLORS.length)];
      roofParapets.push({
        x: cx,
        y: SIDEWALK_HEIGHT + h + 0.28,
        z: cz,
        sx: w + 0.44,
        sy: 0.56,
        sz: d + 0.44,
      });
      roofParapetColors.push(capColor);

      if (rand() > 0.2 && w >= 5 && d >= 5) {
        const uw = Math.min(w * 0.45, 2.2 + rand() * 3.0);
        const ud = Math.min(d * 0.45, 2.2 + rand() * 3.0);
        const uh = 1.1 + rand() * 1.8;
        const ox = (rand() - 0.5) * (w - uw - 1.2);
        const oz = (rand() - 0.5) * (d - ud - 1.2);
        roofUnits.push({
          x: cx + ox,
          y: SIDEWALK_HEIGHT + h + 0.56 + uh / 2,
          z: cz + oz,
          sx: uw,
          sy: uh,
          sz: ud,
        });
        roofUnitColors.push(rand() > 0.45 ? 0xd9dee6 : 0xaeb8c4);

        // Secondary rooftop AC chiller unit for richer skyline tops
        if (w >= 9 && d >= 9 && rand() > 0.38) {
          roofUnits.push({
            x: cx - ox * 0.6,
            y: SIDEWALK_HEIGHT + h + 0.56 + 0.48,
            z: cz - oz * 0.6,
            sx: 1.5,
            sy: 0.96,
            sz: 1.2,
          });
          roofUnitColors.push(0x94a0ad);
        }
      }
    }
  };

  const pushStreetlight = (x, z, rotY) => {
    const poleH = 6.2;
    lampPoles.push({ x, y: SIDEWALK_HEIGHT + poleH / 2, z, sx: 1, sy: 1, sz: 1 });
    const dirX = Math.sin(rotY);
    const dirZ = Math.cos(rotY);
    const bx = x + dirX * 1.55;
    const bz = z + dirZ * 1.55;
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
      x: bx,
      y: SIDEWALK_HEIGHT + poleH - 0.3,
      z: bz,
      ry: rotY,
      sx: 1,
      sy: 1,
      sz: 1,
    });
    // Soft warm amber light pool cast onto damp asphalt below the lamp head
    lampPools.push({
      x: bx + dirX * 0.65,
      y: 0.032,
      z: bz + dirZ * 0.65,
      sx: 10.5,
      sy: 1,
      sz: 10.5,
    });
    // Soft amber halo around fixture head
    lampHalos.push({
      x: bx,
      y: SIDEWALK_HEIGHT + poleH - 0.35,
      z: bz,
      sx: 2.1,
      sy: 2.1,
      sz: 2.1,
    });
    // Subtle AO contact disc at streetlamp base
    radialAODecals.push({ x, y: SIDEWALK_HEIGHT + 0.009, z, sx: 0.95, sy: 1, sz: 0.95 });
    addStaticCylinderCollider(world, RAPIER, x, SIDEWALK_HEIGHT + poleH / 2, z, poleH / 2, 0.14);
  };

  const pushPalm = (x, z, scale = 1) => {
    const ry = rand() * Math.PI * 2;
    const trunkH = 10.6 * scale;
    palmTrunks.push({
      x,
      y: SIDEWALK_HEIGHT - 0.04,
      z,
      ry,
      sx: scale,
      sy: scale,
      sz: scale,
    });
    palmCrowns.push({
      x,
      y: SIDEWALK_HEIGHT + trunkH - 0.35 * scale,
      z,
      ry,
      sx: scale,
      sy: scale,
      sz: scale,
    });
    radialAODecals.push({ x, y: SIDEWALK_HEIGHT + 0.009, z, sx: 1.55 * scale, sy: 1, sz: 1.55 * scale });
    addStaticCylinderCollider(world, RAPIER, x, SIDEWALK_HEIGHT + trunkH * 0.45, z, trunkH * 0.45, 0.24 * scale);
  };

  const pushTree = (x, z, scale = 1) => {
    const trunkH = 2.55 * scale;
    treeTrunks.push({
      x,
      y: SIDEWALK_HEIGHT + trunkH / 2 - 0.04,
      z,
      ry: rand() * Math.PI * 2,
      sx: scale,
      sy: scale,
      sz: scale,
    });
    const color = TREE_COLORS[Math.floor(rand() * TREE_COLORS.length)];
    treeCanopies.push({
      x,
      y: SIDEWALK_HEIGHT + trunkH + 1.05 * scale,
      z,
      ry: rand() * Math.PI * 2,
      sx: 1.08 * scale,
      sy: 1.08 * scale,
      sz: 1.08 * scale,
    });
    treeColors.push(color);
    // Soft contact AO under tree base
    radialAODecals.push({ x, y: SIDEWALK_HEIGHT + 0.009, z, sx: 1.75 * scale, sy: 1, sz: 1.75 * scale });
    addStaticCylinderCollider(world, RAPIER, x, SIDEWALK_HEIGHT + trunkH / 2, z, trunkH / 2, 0.24 * scale);
  };

  const pushPlanter = (x, z, rotY = 0, scale = 1) => {
    const pw = 1.6 * scale;
    const ph = 0.42 * scale;
    const pd = 0.85 * scale;
    planterBoxes.push({ x, y: SIDEWALK_HEIGHT + ph / 2, z, ry: rotY, sx: pw, sy: ph, sz: pd });
    planterSoils.push({ x, y: SIDEWALK_HEIGHT + ph + 0.005, z, ry: rotY, sx: pw - 0.18, sy: 1, sz: pd - 0.18 });
    shrubTransforms.push({ x, y: SIDEWALK_HEIGHT + ph - 0.08, z, ry: rotY + (rand() - 0.5) * 0.25, sx: scale, sy: scale, sz: scale });
    shrubColors.push(SHRUB_COLORS[Math.floor(rand() * SHRUB_COLORS.length)]);
    radialAODecals.push({ x, y: SIDEWALK_HEIGHT + 0.009, z, sx: pw + 0.55, sy: 1, sz: pd + 0.55 });
  };

  const pushBench = (x, z, rotY = 0) => {
    benchTransforms.push({ x, y: SIDEWALK_HEIGHT, z, ry: rotY, sx: 1, sy: 1, sz: 1 });
    radialAODecals.push({ x, y: SIDEWALK_HEIGHT + 0.009, z, ry: rotY, sx: 2.25, sy: 1, sz: 1.15 });
  };

  let landmarkTop = null;

  for (let bx = 0; bx < BLOCKS; bx++) {
    for (let bz = 0; bz < BLOCKS; bz++) {
      const cx = blockCoord(bx);
      const cz = blockCoord(bz);

      // Two-tier beveled sidewalk mesh (exact total height = 0.10m matching physics collider)
      sidewalkBaseTransforms.push({ x: cx, y: 0.025, z: cz, sx: 1, sy: 1, sz: 1 });
      sidewalkTopTransforms.push({ x: cx, y: 0.075, z: cz, sx: 1, sy: 1, sz: 1 });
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

      // Mid-block coastal palm trees & low curb planters along inner avenues
      if (bx === 3 || bx === 4) {
        const treeSide = bx === 3 ? 13.6 : -13.6;
        pushPalm(cx + treeSide, cz - 5.2, 0.92 + rand() * 0.22);
        pushPalm(cx + treeSide, cz + 5.6, 0.86 + rand() * 0.24);
        if (bz >= 2 && bz <= 5) {
          pushPalm(cx + treeSide, cz + 0.4, 1.0 + rand() * 0.2);
        }
        pushPlanter(cx + treeSide, cz + 2.8, Math.PI / 2, 0.92);
        if (bz === 3 || bz === 4) {
          pushPlanter(cx + treeSide, cz - 8.2, Math.PI / 2, 0.88);
        }
        // Extra plaza benches on the wide landmark podium forecourt (clear of all walls)
        if (bx === 3 && bz === 3) {
          pushBench(cx + 10.6, cz + 1.0, Math.PI / 2);
          pushBench(cx + 10.6, cz - 7.8, Math.PI / 2);
        }
      }

      const key = `${bx},${bz}`;
      if (PARK_BLOCKS.has(key)) {
        // Lush sunlit pocket park with textured lawn, stone paths, fountain, benches & planters
        parkLawns.push({ x: cx, y: SIDEWALK_HEIGHT + 0.028, z: cz, sx: PLOT_SIZE + 0.6, sy: 1, sz: PLOT_SIZE + 0.6 });
        parkPaths.push({ x: cx, y: SIDEWALK_HEIGHT + 0.045, z: cz, sx: PLOT_SIZE + 0.8, sy: 1, sz: 3.8 });
        parkPaths.push({ x: cx, y: SIDEWALK_HEIGHT + 0.045, z: cz, sx: 3.8, sy: 1, sz: PLOT_SIZE + 0.8 });

        fountainRims.push({ x: cx, y: SIDEWALK_HEIGHT + 0.42, z: cz, sx: 1, sy: 1, sz: 1 });
        fountainWaters.push({ x: cx, y: SIDEWALK_HEIGHT + 0.64, z: cz, sx: 1, sy: 1, sz: 1 });
        fountainJets.push({ x: cx, y: SIDEWALK_HEIGHT + 1.08, z: cz, sx: 1, sy: 1, sz: 1 });
        addStaticCylinderCollider(world, RAPIER, cx, SIDEWALK_HEIGHT + 0.42, cz, 0.42, 3.0);

        // 4 park benches facing the central fountain
        pushBench(cx, cz - 4.8, 0);
        pushBench(cx, cz + 4.8, Math.PI);
        pushBench(cx - 4.8, cz, Math.PI / 2);
        pushBench(cx + 4.8, cz, -Math.PI / 2);

        // 4 corner trees + low corner shrubs/planters
        const tOff = 7.8;
        pushTree(cx - tOff, cz - tOff, 1.05 + rand() * 0.25);
        pushTree(cx + tOff, cz - tOff, 0.95 + rand() * 0.3);
        pushTree(cx - tOff, cz + tOff, 1.0 + rand() * 0.25);
        pushTree(cx + tOff, cz + tOff, 0.9 + rand() * 0.3);

        pushPlanter(cx - 3.6, cz - 10.6, 0, 1.0);
        pushPlanter(cx + 3.6, cz - 10.6, 0, 1.0);
        pushPlanter(cx - 3.6, cz + 10.6, 0, 1.0);
        pushPlanter(cx + 3.6, cz + 10.6, 0, 1.0);
        continue;
      }

      const distNorm = Math.hypot(bx - 3.5, bz - 3.5) / 4.95;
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

      const archetype = rand();
      const pickColor = () => BUILDING_PALETTE[Math.floor(rand() * BUILDING_PALETTE.length)];

      if (isDowntown && archetype < 0.45) {
        const podH = 5.5 + rand() * 4.5;
        const w = 15 + rand() * 6;
        const d = 15 + rand() * 6;
        const towerH = 26 + rand() * 19;
        const baseColor = pickColor();
        const podColor = rand() > 0.4 ? 0xefe6d5 : baseColor;
        pushBuilding(cx, cz, 22, podH, 22, podColor, true);
        pushBuilding(cx + (rand() - 0.5) * 2, cz + (rand() - 0.5) * 2, w * 0.72, towerH, d * 0.72, baseColor, true);
      } else if (archetype < 0.5) {
        const subOffsets = [
          [-6.5, -6.5],
          [6.5, -6.5],
          [-6.5, 6.5],
          [6.5, 6.5],
        ];
        for (const [ox, oz] of subOffsets) {
          if (rand() < 0.14) {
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

  // Two-tier beveled sidewalks with procedural PBR maps
  const sidewalkMaps = createSidewalkMaps();
  const sidewalkBaseGeo = new THREE.BoxGeometry(BLOCK_TOTAL, SIDEWALK_HEIGHT * 0.5, BLOCK_TOTAL);
  const sidewalkTopGeo = new THREE.BoxGeometry(BLOCK_TOTAL - 0.24, SIDEWALK_HEIGHT * 0.5, BLOCK_TOTAL - 0.24);
  const sidewalkCurbMat = new THREE.MeshStandardMaterial({
    color: 0xc8c3ba,
    roughness: 0.88,
    metalness: 0.02,
  });
  const sidewalkTopMat = new THREE.MeshStandardMaterial({
    map: sidewalkMaps.map,
    roughnessMap: sidewalkMaps.roughnessMap,
    bumpMap: sidewalkMaps.bumpMap,
    bumpScale: 0.055,
    roughness: 1.0,
    metalness: 0.02,
  });
  cityGroup.add(buildInstanced(sidewalkBaseGeo, sidewalkCurbMat, sidewalkBaseTransforms, null, { receiveShadow: true }));
  cityGroup.add(buildInstanced(sidewalkTopGeo, sidewalkTopMat, sidewalkTopTransforms, null, { receiveShadow: true }));
  track(
    sidewalkBaseGeo,
    sidewalkTopGeo,
    sidewalkCurbMat,
    sidewalkTopMat,
    sidewalkMaps.map,
    sidewalkMaps.roughnessMap,
    sidewalkMaps.bumpMap
  );

  // Pocket park textured lawns, stone paver paths, and fountains
  const grassMaps = createGrassMaps();
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassMaps.map,
    roughnessMap: grassMaps.roughnessMap,
    bumpMap: grassMaps.bumpMap,
    bumpScale: 0.04,
    roughness: 1.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const paverMaps = createPlazaPaverMaps();
  const pathMat = new THREE.MeshStandardMaterial({
    map: paverMaps.map,
    roughnessMap: paverMaps.roughnessMap,
    bumpMap: paverMaps.bumpMap,
    bumpScale: 0.05,
    roughness: 1.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  cityGroup.add(buildInstanced(markPlaneGeo, grassMat, parkLawns, null, { receiveShadow: true }));
  cityGroup.add(buildInstanced(markPlaneGeo, pathMat, parkPaths, null, { receiveShadow: true }));
  track(
    grassMat,
    grassMaps.map,
    grassMaps.roughnessMap,
    grassMaps.bumpMap,
    pathMat,
    paverMaps.map,
    paverMaps.roughnessMap,
    paverMaps.bumpMap
  );

  const fountainRimGeo = new THREE.CylinderGeometry(3.0, 3.22, 0.84, 24);
  const fountainRimMat = new THREE.MeshStandardMaterial({ color: 0xe2dbd0, roughness: 0.8, metalness: 0.02 });
  const fountainWaterGeo = new THREE.CylinderGeometry(2.58, 2.58, 0.14, 24);
  const fountainWaterMat = new THREE.MeshStandardMaterial({
    color: 0x2eb6f0,
    roughness: 0.08,
    metalness: 0.25,
  });
  const fountainJetGeo = new THREE.CylinderGeometry(0.18, 0.42, 0.9, 12);
  const fountainJetMat = new THREE.MeshStandardMaterial({
    color: 0xdff5ff,
    roughness: 0.12,
    metalness: 0.1,
  });
  cityGroup.add(buildInstanced(fountainRimGeo, fountainRimMat, fountainRims, null, { castShadow: true, receiveShadow: true }));
  cityGroup.add(buildInstanced(fountainWaterGeo, fountainWaterMat, fountainWaters, null, { receiveShadow: true }));
  cityGroup.add(buildInstanced(fountainJetGeo, fountainJetMat, fountainJets, null, { castShadow: true }));
  track(fountainRimGeo, fountainRimMat, fountainWaterGeo, fountainWaterMat, fountainJetGeo, fountainJetMat);

  // Building pools with full PBR splits (matte plaster ~0.83 vs semi-gloss reflective glass/metal ~0.16)
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const makeBuildingMat = (maps) =>
    new THREE.MeshStandardMaterial({
      map: maps.map,
      roughnessMap: maps.roughnessMap,
      metalnessMap: maps.metalnessMap,
      bumpMap: maps.bumpMap,
      bumpScale: 0.08,
      emissive: 0xffcf91,
      emissiveMap: maps.emissiveMap,
      emissiveIntensity: 0.62,
      roughness: 1.0,
      metalness: 1.0,
    });

  const lowMapsA = createFacadeMaps(3, 4, 303);
  const lowMapsB = createFacadeMaps(4, 3, 309);
  const midMaps = createFacadeMaps(6, 4, 404);
  const tallMaps = createFacadeMaps(10, 4, 505);

  const lowMatA = makeBuildingMat(lowMapsA);
  const lowMatB = makeBuildingMat(lowMapsB);
  const midMat = makeBuildingMat(midMaps);
  const tallMat = makeBuildingMat(tallMaps);

  if (lowBuildingsA.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, lowMatA, lowBuildingsA, lowColorsA, { castShadow: true, receiveShadow: true }));
  }
  if (lowBuildingsB.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, lowMatB, lowBuildingsB, lowColorsB, { castShadow: true, receiveShadow: true }));
  }
  if (midBuildings.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, midMat, midBuildings, midColors, { castShadow: true, receiveShadow: true }));
  }
  if (tallBuildings.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, tallMat, tallBuildings, tallColors, { castShadow: true, receiveShadow: true }));
  }
  track(
    unitBoxGeo,
    lowMatA,
    lowMatB,
    midMat,
    tallMat,
    ...Object.values(lowMapsA),
    ...Object.values(lowMapsB),
    ...Object.values(midMaps),
    ...Object.values(tallMaps)
  );

  // Architectural trim props (plinths, cornices, balconies, facade AC units, roof units)
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x767c85, roughness: 0.86, metalness: 0.08 });
  const corniceMat = new THREE.MeshStandardMaterial({ color: 0xe9e3d8, roughness: 0.8, metalness: 0.04 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.16 });
  const acMat = new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.56, metalness: 0.42 });

  if (basePlinths.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, plinthMat, basePlinths, null, { receiveShadow: true }));
  }
  if (corniceBands.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, corniceMat, corniceBands, null, { castShadow: true, receiveShadow: true }));
  }
  if (roofParapets.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, roofMat, roofParapets, roofParapetColors, { castShadow: true, receiveShadow: true }));
  }
  if (roofUnits.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, roofMat, roofUnits, roofUnitColors, { castShadow: true, receiveShadow: true }));
  }
  if (facadeACUnits.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, acMat, facadeACUnits, null, { castShadow: true, receiveShadow: true }));
  }

  const balconyGeo = createBalconyGeometry();
  const balconyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.25 });
  if (balconies.length) {
    cityGroup.add(buildInstanced(balconyGeo, balconyMat, balconies, balconyColors, { castShadow: true, receiveShadow: true }));
  }
  track(plinthMat, corniceMat, roofMat, acMat, balconyGeo, balconyMat);

  // Landmark rooftop spire/beacon on central tower
  if (landmarkTop) {
    const spireGeo = new THREE.CylinderGeometry(0.18, 0.55, 16, 12);
    const spireMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, metalness: 0.78, roughness: 0.26 });
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.set(landmarkTop.x, landmarkTop.y + 8, landmarkTop.z);
    cityGroup.add(spire);

    const beaconGeo = new THREE.SphereGeometry(0.65, 12, 10);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff595e,
      emissive: 0xff595e,
      emissiveIntensity: 1.25,
      roughness: 0.28,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(landmarkTop.x, landmarkTop.y + 16.2, landmarkTop.z);
    cityGroup.add(beacon);

    track(spireGeo, spireMat, beaconGeo, beaconMat);
  }

  // Streetlights (metallic powder-coated finish catches coastal PMREM reflection)
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.145, 6.2, 10);
  const armGeo = new THREE.BoxGeometry(0.16, 0.14, 1.75);
  const bulbGeo = new THREE.BoxGeometry(0.38, 0.16, 0.62);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x313c4c, metalness: 0.72, roughness: 0.34 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe8b5,
    emissive: 0xffb34d,
    emissiveIntensity: 2.35,
    roughness: 0.18,
  });

  cityGroup.add(buildInstanced(poleGeo, poleMat, lampPoles, null, { castShadow: true, receiveShadow: true }));
  cityGroup.add(buildInstanced(armGeo, poleMat, lampArms, null, { castShadow: false }));
  cityGroup.add(buildInstanced(bulbGeo, bulbMat, lampBulbs, null, { castShadow: false }));
  track(poleGeo, poleMat, armGeo, bulbGeo, bulbMat);

  // Additive warm amber streetlight pools on damp asphalt & fixture halos (zero PointLight cost!)
  const amberPoolTex = createGlowPoolTexture('rgba(255, 196, 112, 0.28)', 'rgba(255, 152, 68, 0.1)');
  const amberPoolMat = new THREE.MeshBasicMaterial({
    map: amberPoolTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  let amberPoolMesh = null;
  if (lampPools.length) {
    amberPoolMesh = buildInstanced(markPlaneGeo, amberPoolMat, lampPools, null, { renderOrder: 1 });
    cityGroup.add(amberPoolMesh);
  }
  const haloGeo = new THREE.SphereGeometry(0.62, 14, 10);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xffb454) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vNormalView = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
        float glow = pow(ndv, 3.8) * 0.58;
        gl_FragColor = vec4(uColor * glow, glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  let haloMesh = null;
  if (lampHalos.length) {
    haloMesh = buildInstanced(haloGeo, haloMat, lampHalos, null, { renderOrder: 2 });
    cityGroup.add(haloMesh);
  }
  track(amberPoolTex, amberPoolMat, haloGeo, haloMat);

  // Organic multi-cluster trees with tapered furrowed bark & subtle shader wind sway
  const barkMaps = createBarkMaps();
  const foliageMaps = createFoliageMaps();

  const trunkGeo = createTaperedTrunkGeometry();
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    roughnessMap: barkMaps.roughnessMap,
    bumpMap: barkMaps.bumpMap,
    bumpScale: 0.06,
    roughness: 1.0,
    metalness: 0.0,
  });

  const canopyGeo = createOrganicCanopyGeometry();
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: foliageMaps.map,
    roughnessMap: foliageMaps.roughnessMap,
    bumpMap: foliageMaps.bumpMap,
    bumpScale: 0.035,
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
  });
  attachWindSway(canopyMat, windUniform, 0.095);

  if (treeTrunks.length) {
    cityGroup.add(buildInstanced(trunkGeo, trunkMat, treeTrunks, null, { castShadow: true, receiveShadow: true }));
    cityGroup.add(buildInstanced(canopyGeo, canopyMat, treeCanopies, treeColors, { castShadow: true, receiveShadow: true }));
  }
  track(
    trunkGeo,
    trunkMat,
    canopyGeo,
    canopyMat,
    barkMaps.map,
    barkMaps.roughnessMap,
    barkMaps.bumpMap,
    foliageMaps.map,
    foliageMaps.roughnessMap,
    foliageMaps.bumpMap
  );

  // Coastal California palm trees lining the central sunset boulevard
  const palmBarkMaps = createPalmBarkMaps();
  const palmTrunkGeo = createPalmTrunkGeometry();
  const palmTrunkMat = new THREE.MeshStandardMaterial({
    map: palmBarkMaps.map,
    bumpMap: palmBarkMaps.bumpMap,
    bumpScale: 0.075,
    roughness: 0.9,
    metalness: 0.02,
  });
  const palmCrownGeo = createPalmCrownGeometry();
  const palmCrownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.04,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  attachWindSway(palmCrownMat, windUniform, 0.18);
  if (palmTrunks.length) {
    cityGroup.add(buildInstanced(palmTrunkGeo, palmTrunkMat, palmTrunks, null, { castShadow: true, receiveShadow: true }));
    cityGroup.add(buildInstanced(palmCrownGeo, palmCrownMat, palmCrowns, null, { castShadow: true, receiveShadow: true }));
  }
  track(palmBarkMaps.map, palmBarkMaps.bumpMap, palmTrunkGeo, palmTrunkMat, palmCrownGeo, palmCrownMat);

  // Low curb planters & swaying organic shrubs
  const planterMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.85, metalness: 0.02 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x4f3d2f, roughness: 0.96, metalness: 0.0 });
  const shrubGeo = createShrubGeometry();
  const shrubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: foliageMaps.map,
    roughnessMap: foliageMaps.roughnessMap,
    bumpMap: foliageMaps.bumpMap,
    bumpScale: 0.03,
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
  });
  attachWindSway(shrubMat, windUniform, 0.035);

  if (planterBoxes.length) {
    cityGroup.add(buildInstanced(unitBoxGeo, planterMat, planterBoxes, null, { castShadow: true, receiveShadow: true }));
    cityGroup.add(buildInstanced(markPlaneGeo, soilMat, planterSoils, null, { receiveShadow: true }));
    cityGroup.add(buildInstanced(shrubGeo, shrubMat, shrubTransforms, shrubColors, { castShadow: true, receiveShadow: true }));
  }
  track(planterMat, soilMat, shrubGeo, shrubMat);

  // Plaza benches (warm wood slats + dark cast-iron frames)
  const { woodGeo: benchWoodGeo, metalGeo: benchMetalGeo } = createBenchGeometry();
  const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0xb97a49, roughness: 0.72, metalness: 0.02 });
  const benchMetalMat = new THREE.MeshStandardMaterial({ color: 0x2d3642, roughness: 0.42, metalness: 0.72 });
  if (benchTransforms.length) {
    cityGroup.add(buildInstanced(benchWoodGeo, benchWoodMat, benchTransforms, null, { castShadow: true, receiveShadow: true }));
    cityGroup.add(buildInstanced(benchMetalGeo, benchMetalMat, benchTransforms, null, { castShadow: true, receiveShadow: true }));
  }
  track(benchWoodGeo, benchWoodMat, benchMetalGeo, benchMetalMat);

  // Subtle Contact / Ambient Occlusion Grounding Decals (2 draw calls total)
  const radialAOTex = createRadialAOTexture();
  const radialAOMat = new THREE.MeshBasicMaterial({
    map: radialAOTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  if (radialAODecals.length) {
    cityGroup.add(buildInstanced(markPlaneGeo, radialAOMat, radialAODecals, null, { renderOrder: 1 }));
  }

  const linearAOTex = createLinearAOTexture();
  const linearAOMat = new THREE.MeshBasicMaterial({
    map: linearAOTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  if (linearAODecals.length) {
    cityGroup.add(buildInstanced(markPlaneGeo, linearAOMat, linearAODecals, null, { renderOrder: 1 }));
  }
  track(radialAOMat, radialAOTex, linearAOMat, linearAOTex);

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
  track(perimeterMat);

  addStaticBoxCollider(world, RAPIER, 0, 5, -wallOffset, wallSpan, 10, wallThick);
  addStaticBoxCollider(world, RAPIER, 0, 5, wallOffset, wallSpan, 10, wallThick);
  addStaticBoxCollider(world, RAPIER, -wallOffset, 5, 0, wallThick, 10, wallSpan);
  addStaticBoxCollider(world, RAPIER, wallOffset, 5, 0, wallThick, 10, wallSpan);

  // =========================================================================
  // Coastal Dusk Sports Car Traffic (Batched InstancedMesh — ~7 draw calls!)
  // =========================================================================
  const carColorsPalette = [
    0xf2b71c, // signature sunset yellow supercar
    0xc93535, // crimson red
    0xcfd7e2, // metallic silver
    0x274c82, // midnight cobalt
    0xe8eaed, // pearl white
    0x3f4652, // stealth graphite
  ];

  const trafficCars = [];
  const laneRoads = [-84, -42, 0, 42, 84];
  const LANE_OFFSET = 3.0;
  const ROAD_LIMIT = HALF_SPAN - 10;

  // Hero opening boulevard cars visible right at spawn on central avenue (z = -16..-28)
  trafficCars.push({ axis: 'z', road: 0, dir: 1, pos: -21, speed: 12.2, baseSpeed: 12.2, color: 0xf2b71c });
  trafficCars.push({ axis: 'z', road: 0, dir: -1, pos: -28, speed: 13.0, baseSpeed: 13.0, color: 0xd13838 });
  trafficCars.push({ axis: 'x', road: -42, dir: 1, pos: -18, speed: 11.4, baseSpeed: 11.4, color: 0xf2b71c });
  trafficCars.push({ axis: 'x', road: 0, dir: -1, pos: 34, speed: 11.8, baseSpeed: 11.8, color: 0xcfd7e2 });

  // Populate remaining avenues for lively coastal city traffic
  for (let i = 0; i < 20; i++) {
    const axis = i % 2 === 0 ? 'z' : 'x';
    const road = laneRoads[i % laneRoads.length];
    const dir = i % 4 < 2 ? 1 : -1;
    let pos = -ROAD_LIMIT + ((i * 57) % (ROAD_LIMIT * 2));
    // Keep opening spawn intersection completely clear on initial frame
    if (road === 0 && Math.abs(pos) < 16) pos += pos >= 0 ? 28 : -28;
    const baseSpeed = 9.5 + (i % 5) * 1.4;
    const color = carColorsPalette[(i + 1) % carColorsPalette.length];
    trafficCars.push({ axis, road, dir, pos, speed: baseSpeed, baseSpeed, color });
  }

  const carBodyGeo = createSportsCarBodyGeometry();
  const carGlassGeo = createSportsCarGlassGeometry();
  const carWheelsGeo = createSportsCarWheelsGeometry();
  const lampPairGeo = new THREE.BoxGeometry(0.42, 0.14, 0.08);
  const tailBarGeo = new THREE.BoxGeometry(1.56, 0.12, 0.08);
  const carGlowPlaneGeo = new THREE.PlaneGeometry(1, 1);
  carGlowPlaneGeo.rotateX(-Math.PI / 2);

  const carBodyMaps = createVehicleBodyMaps();
  const carGlassMaps = createVehicleGlassMaps();
  const wheelMaps = createWheelMaps();

  const carBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: carBodyMaps.map,
    roughnessMap: carBodyMaps.roughnessMap,
    metalnessMap: carBodyMaps.metalnessMap,
    roughness: 1.0,
    metalness: 1.0,
  });
  const carGlassMat = new THREE.MeshStandardMaterial({
    map: carGlassMaps.map,
    roughnessMap: carGlassMaps.roughnessMap,
    metalnessMap: carGlassMaps.metalnessMap,
    roughness: 1.0,
    metalness: 1.0,
  });
  const carWheelMat = new THREE.MeshStandardMaterial({
    map: wheelMaps.map,
    roughnessMap: wheelMaps.roughnessMap,
    metalnessMap: wheelMaps.metalnessMap,
    roughness: 1.0,
    metalness: 1.0,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf });
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2f2f });

  const headlightPoolTex = createGlowPoolTexture('rgba(255, 240, 195, 0.42)', 'rgba(255, 224, 155, 0.12)');
  const headlightPoolMat = new THREE.MeshBasicMaterial({
    map: headlightPoolTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const taillightPoolTex = createGlowPoolTexture('rgba(255, 48, 36, 0.42)', 'rgba(255, 28, 22, 0.12)');
  const taillightPoolMat = new THREE.MeshBasicMaterial({
    map: taillightPoolTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const carCount = trafficCars.length;
  const carBodyMesh = new THREE.InstancedMesh(carBodyGeo, carBodyMat, carCount);
  const carGlassMesh = new THREE.InstancedMesh(carGlassGeo, carGlassMat, carCount);
  const carWheelMesh = new THREE.InstancedMesh(carWheelsGeo, carWheelMat, carCount);
  const carHeadL = new THREE.InstancedMesh(lampPairGeo, headlightMat, carCount);
  const carHeadR = new THREE.InstancedMesh(lampPairGeo, headlightMat, carCount);
  const carTailMesh = new THREE.InstancedMesh(tailBarGeo, taillightMat, carCount);
  const carHeadPoolMesh = new THREE.InstancedMesh(carGlowPlaneGeo, headlightPoolMat, carCount);
  const carTailPoolMesh = new THREE.InstancedMesh(carGlowPlaneGeo, taillightPoolMat, carCount);

  carBodyMesh.castShadow = true;
  carBodyMesh.receiveShadow = true;
  carBodyMesh.frustumCulled = false;
  carGlassMesh.frustumCulled = false;
  carWheelMesh.castShadow = true;
  carWheelMesh.frustumCulled = false;
  carHeadL.frustumCulled = false;
  carHeadR.frustumCulled = false;
  carTailMesh.frustumCulled = false;
  carHeadPoolMesh.frustumCulled = false;
  carTailPoolMesh.frustumCulled = false;
  carHeadPoolMesh.renderOrder = 2;
  carTailPoolMesh.renderOrder = 2;

  const tmpColor = new THREE.Color();
  for (let i = 0; i < carCount; i++) {
    tmpColor.setHex(trafficCars[i].color);
    carBodyMesh.setColorAt(i, tmpColor);
  }
  carBodyMesh.instanceColor.needsUpdate = true;

  cityGroup.add(
    carBodyMesh,
    carGlassMesh,
    carWheelMesh,
    carHeadL,
    carHeadR,
    carTailMesh,
    carHeadPoolMesh,
    carTailPoolMesh
  );
  track(
    carBodyGeo,
    carGlassGeo,
    carWheelsGeo,
    lampPairGeo,
    tailBarGeo,
    carGlowPlaneGeo,
    carBodyMat,
    carGlassMat,
    carWheelMat,
    ...Object.values(carBodyMaps),
    ...Object.values(carGlassMaps),
    ...Object.values(wheelMaps),
    headlightMat,
    taillightMat,
    headlightPoolTex,
    headlightPoolMat,
    taillightPoolTex,
    taillightPoolMat
  );

  const carDummy = new THREE.Object3D();
  const trafficCoords = trafficCars.map(() => ({ x: 0, z: 0, axis: 'z', dir: 1 }));
  let lastTrafficTime = 0;

  const updateTraffic = (dt, playerPos) => {
    for (let i = 0; i < carCount; i++) {
      const car = trafficCars[i];
      let targetSpeed = car.baseSpeed;

      // Compute current world coordinates & forward vector
      let cx, cz, ry, fx, fz;
      if (car.axis === 'z') {
        cx = car.road - car.dir * LANE_OFFSET;
        cz = car.pos;
        ry = car.dir > 0 ? 0 : Math.PI;
        fx = 0;
        fz = car.dir;
      } else {
        cx = car.pos;
        cz = car.road + car.dir * LANE_OFFSET;
        ry = car.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        fx = car.dir;
        fz = 0;
      }

      // Smooth braking avoidance if player stands directly in car's forward lane
      if (playerPos) {
        const dx = playerPos.x - cx;
        const dz = playerPos.z - cz;
        const ahead = dx * fx + dz * fz;
        const lateral = Math.abs(-dx * fz + dz * fx);
        if (ahead > 0.5 && ahead < 8.5 && lateral < 2.2) {
          targetSpeed = ahead < 4.5 ? 0 : car.baseSpeed * 0.3;
        }
      }

      car.speed += (targetSpeed - car.speed) * Math.min(1, dt * 6.5);
      car.pos += car.dir * car.speed * dt;
      if (car.pos > ROAD_LIMIT) car.pos -= ROAD_LIMIT * 2;
      if (car.pos < -ROAD_LIMIT) car.pos += ROAD_LIMIT * 2;

      if (car.axis === 'z') {
        cx = car.road - car.dir * LANE_OFFSET;
        cz = car.pos;
      } else {
        cx = car.pos;
        cz = car.road + car.dir * LANE_OFFSET;
      }

      trafficCoords[i].x = cx;
      trafficCoords[i].z = cz;
      trafficCoords[i].axis = car.axis;
      trafficCoords[i].dir = car.dir;

      carDummy.position.set(cx, 0, cz);
      carDummy.rotation.set(0, ry, 0);
      carDummy.scale.set(1, 1, 1);
      carDummy.updateMatrix();
      carBodyMesh.setMatrixAt(i, carDummy.matrix);
      carGlassMesh.setMatrixAt(i, carDummy.matrix);
      carWheelMesh.setMatrixAt(i, carDummy.matrix);

      // Right vector (+X local rotated by ry)
      const rx = fz;
      const rz = -fx;

      // Headlights left/right front bumper
      carDummy.position.set(cx + fx * 2.16 - rx * 0.62, 0.52, cz + fz * 2.16 - rz * 0.62);
      carDummy.rotation.set(0, ry, 0);
      carDummy.scale.set(1, 1, 1);
      carDummy.updateMatrix();
      carHeadL.setMatrixAt(i, carDummy.matrix);

      carDummy.position.set(cx + fx * 2.16 + rx * 0.62, 0.52, cz + fz * 2.16 + rz * 0.62);
      carDummy.updateMatrix();
      carHeadR.setMatrixAt(i, carDummy.matrix);

      // Red taillight LED bar rear
      carDummy.position.set(cx - fx * 2.16, 0.62, cz - fz * 2.16);
      carDummy.updateMatrix();
      carTailMesh.setMatrixAt(i, carDummy.matrix);

      // Additive warm headlight road cone pool & red taillight sheen reflection pool
      carDummy.position.set(cx + fx * 6.2, 0.036, cz + fz * 6.2);
      carDummy.rotation.set(0, ry, 0);
      carDummy.scale.set(4.6, 1, 10.5);
      carDummy.updateMatrix();
      carHeadPoolMesh.setMatrixAt(i, carDummy.matrix);

      carDummy.position.set(cx - fx * 4.4, 0.035, cz - fz * 4.4);
      carDummy.scale.set(4.0, 1, 6.2);
      carDummy.updateMatrix();
      carTailPoolMesh.setMatrixAt(i, carDummy.matrix);
    }

    carBodyMesh.instanceMatrix.needsUpdate = true;
    carGlassMesh.instanceMatrix.needsUpdate = true;
    carWheelMesh.instanceMatrix.needsUpdate = true;
    carHeadL.instanceMatrix.needsUpdate = true;
    carHeadR.instanceMatrix.needsUpdate = true;
    carTailMesh.instanceMatrix.needsUpdate = true;
    carHeadPoolMesh.instanceMatrix.needsUpdate = true;
    carTailPoolMesh.instanceMatrix.needsUpdate = true;
  };

  updateTraffic(0, null);

  // Unchanged spawn in the open central intersection facing north (-Z)
  const spawnPosition = new THREE.Vector3(0, 1.0, 2.0);

  return {
    spawnPosition,
    stats: {
      blocks: BLOCKS * BLOCKS,
      buildings: totalBuildingColliders,
      streetlights: lampPoles.length,
      trees: treeTrunks.length + palmTrunks.length,
      palms: palmTrunks.length,
      traffic: carCount,
      planters: planterBoxes.length,
      benches: benchTransforms.length,
      balconies: balconies.length,
      manholes: manholes.length,
    },
    getTrafficSnapshot() {
      return trafficCoords;
    },
    setQuality(tier) {
      const showGlows = tier !== 'low';
      if (amberPoolMesh) amberPoolMesh.visible = showGlows;
      if (haloMesh) haloMesh.visible = showGlows;
      carHeadPoolMesh.visible = showGlows;
      carTailPoolMesh.visible = showGlows;
      carBodyMesh.castShadow = tier !== 'low';
      carWheelMesh.castShadow = tier === 'high';
    },
    update(camera, elapsedTimeSec = 0, playerPos = null) {
      const dt = Math.min(0.05, Math.max(0, elapsedTimeSec - lastTrafficTime));
      lastTrafficTime = elapsedTimeSec;
      sky.mesh.position.set(camera.position.x, 0, camera.position.z);
      sky.mat.uniforms.uTime.value = elapsedTimeSec;
      windUniform.uWindTime.value = elapsedTimeSec;
      updateTraffic(dt, playerPos);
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
