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
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size);

  cCtx.fillStyle = '#555c67';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(228, 228, 228)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(101);

  // Seamless radial weathering blotches (dust & darker wear patches)
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 28 + rand() * 88;
    const isDark = rand() > 0.45;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        const cGrad = cCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
        cGrad.addColorStop(0, isDark ? 'rgba(40, 44, 50, 0.17)' : 'rgba(134, 138, 142, 0.12)');
        cGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        cCtx.fillStyle = cGrad;
        cCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);

        const rGrad = rCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
        rGrad.addColorStop(0, isDark ? 'rgba(160, 160, 160, 0.45)' : 'rgba(246, 246, 246, 0.35)');
        rGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        rCtx.fillStyle = rGrad;
        rCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
    }
  }

  // Subtle asphalt tar seams
  cCtx.strokeStyle = 'rgba(32, 36, 42, 0.2)';
  rCtx.strokeStyle = 'rgba(148, 148, 148, 0.38)';
  bCtx.strokeStyle = 'rgba(88, 88, 88, 0.42)';
  for (let s = 0; s < 5; s++) {
    let x = rand() * size;
    cCtx.lineWidth = 1.5;
    rCtx.lineWidth = 2.0;
    bCtx.lineWidth = 1.5;
    cCtx.beginPath();
    rCtx.beginPath();
    bCtx.beginPath();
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

  // Mineral aggregate speckle
  for (let i = 0; i < 24000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = rand() > 0.72 ? 2 : 1;
    const h = rand() > 0.72 ? 2 : 1;
    const bright = rand();
    if (bright > 0.65) {
      const shade = 104 + Math.floor(rand() * 34);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 3}, ${shade + 6}, 0.28)`;
      rCtx.fillStyle = 'rgba(182, 182, 182, 0.4)';
      bCtx.fillStyle = 'rgba(186, 186, 186, 0.45)';
    } else if (bright < 0.32) {
      const shade = 44 + Math.floor(rand() * 20);
      cCtx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.34)`;
      rCtx.fillStyle = 'rgba(244, 244, 244, 0.45)';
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

  return {
    map: configureTex(cCan, true, repeatCount),
    roughnessMap: configureTex(rCan, false, repeatCount),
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
// Sky Dome Shader (Tone-mapped & Color-space Matched to Scene Fog)
// =============================================================================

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
    bumpMap: asphaltMaps.bumpMap,
    bumpScale: 0.045,
    roughness: 1.0,
    metalness: 0.04,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.position.y = 0;
  cityGroup.add(groundMesh);
  track(groundGeo, groundMat, asphaltMaps.map, asphaltMaps.roughnessMap, asphaltMaps.bumpMap);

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

  const treeTrunks = [];
  const treeCanopies = [];
  const treeColors = [];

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
    // Subtle AO contact disc at streetlamp base
    radialAODecals.push({ x, y: SIDEWALK_HEIGHT + 0.009, z, sx: 0.95, sy: 1, sz: 0.95 });
    addStaticCylinderCollider(world, RAPIER, x, SIDEWALK_HEIGHT + poleH / 2, z, poleH / 2, 0.14);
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

      // Mid-block boulevard trees & low curb planters along inner avenues
      if (bx === 3 || bx === 4) {
        const treeSide = bx === 3 ? 13.6 : -13.6;
        pushTree(cx + treeSide, cz - 3.5, 0.86 + rand() * 0.18);
        pushTree(cx + treeSide, cz + 5.5, 0.82 + rand() * 0.18);
        pushPlanter(cx + treeSide, cz + 1.0, Math.PI / 2, 0.96);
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
      emissive: 0xffeed2,
      emissiveMap: maps.emissiveMap,
      emissiveIntensity: 0.24,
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
    color: 0xfff6dc,
    emissive: 0xffd57d,
    emissiveIntensity: 0.75,
    roughness: 0.22,
  });

  cityGroup.add(buildInstanced(poleGeo, poleMat, lampPoles, null, { castShadow: true, receiveShadow: true }));
  cityGroup.add(buildInstanced(armGeo, poleMat, lampArms, null, { castShadow: false }));
  cityGroup.add(buildInstanced(bulbGeo, bulbMat, lampBulbs, null, { castShadow: false }));
  track(poleGeo, poleMat, armGeo, bulbGeo, bulbMat);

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

  // Unchanged spawn in the open central intersection facing north (-Z)
  const spawnPosition = new THREE.Vector3(0, 1.0, 2.0);

  return {
    spawnPosition,
    stats: {
      blocks: BLOCKS * BLOCKS,
      buildings: totalBuildingColliders,
      streetlights: lampPoles.length,
      trees: treeTrunks.length,
      planters: planterBoxes.length,
      benches: benchTransforms.length,
      balconies: balconies.length,
      manholes: manholes.length,
    },
    update(camera, elapsedTimeSec = 0) {
      sky.mesh.position.set(camera.position.x, 0, camera.position.z);
      windUniform.uWindTime.value = elapsedTimeSec;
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
