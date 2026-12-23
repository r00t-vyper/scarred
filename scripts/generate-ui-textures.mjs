import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.join(process.cwd(), 'public', 'assets', 'ui');
fs.mkdirSync(OUT_DIR, { recursive: true });

// --- Pure Node PNG encoder (RGBA 8-bit) ---
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function writePng(name, w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(OUT_DIR, name), png);
}

// --- Deterministic periodic noise for seamless pixel-art textures ---
function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function tileNoise(x, y, w, h, cell, seed) {
  const fx = (x / cell);
  const fy = (y / cell);
  const gw = Math.max(1, Math.round(w / cell));
  const gh = Math.max(1, Math.round(h / cell));
  const x0 = Math.floor(fx) % gw;
  const y0 = Math.floor(fy) % gh;
  const x1 = (x0 + 1) % gw;
  const y1 = (y0 + 1) % gh;
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
function clamp(v) { return Math.max(0, Math.min(255, Math.round(v))); }
function setPx(buf, w, h, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  buf[i] = clamp(r);
  buf[i + 1] = clamp(g);
  buf[i + 2] = clamp(b);
  buf[i + 3] = clamp(a);
}
function blendPx(buf, w, h, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  const f = a / 255;
  buf[i] = clamp(buf[i] * (1 - f) + r * f);
  buf[i + 1] = clamp(buf[i + 1] * (1 - f) + g * f);
  buf[i + 2] = clamp(buf[i + 2] * (1 - f) + b * f);
  buf[i + 3] = clamp(Math.max(buf[i + 3], a));
}
function mixCol(c1, c2, t) {
  return [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t];
}

// --- 1. Seamless Pixel-Art Metal Textures ---
function makeTex(w, h, fn) {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Snap to 2x2 pixel-art blocks slightly for authentic crisp rust grain
      const [r, g, b, a = 255] = fn(x, y, w, h);
      setPx(buf, w, h, x, y, r, g, b, a);
    }
  }
  return buf;
}

function sampleRust(x, y, w, h, seed = 11, brighten = 1.0) {
  const qx = x - (x % 2);
  const qy = y - (y % 2);
  const n1 = tileNoise(qx, qy, w, h, 16, seed);
  const n2 = tileNoise(qx, qy, w, h, 8, seed + 17);
  const n3 = hash2(qx, qy, seed + 53);
  const m = n1 * 0.55 + n2 * 0.32 + n3 * 0.13;
  // Palette directly matching the attached SCARRED orange-rust master sheet
  const deep = [84, 34, 16];
  const mid = [148, 66, 26];
  const bright = [194, 96, 40];
  const flake = [110, 48, 22];
  let c = m < 0.42 ? mixCol(deep, mid, m / 0.42) : mixCol(mid, bright, (m - 0.42) / 0.58);
  if (n2 > 0.72 && n3 > 0.58) c = mixCol(c, [66, 28, 15], 0.55); // oxide pit
  if (n1 < 0.22 && n3 < 0.35) c = mixCol(c, flake, 0.5);
  // Subtle micro pixel bevel variation inside 2x2 cluster
  const micro = (hash2(x, y, seed + 99) - 0.5) * 14;
  return [(c[0] + micro) * brighten, (c[1] + micro * 0.7) * brighten, (c[2] + micro * 0.5) * brighten, 255];
}

function sampleSteel(x, y, w, h, seed = 29, brighten = 1.0) {
  const qx = x - (x % 2);
  const qy = y - (y % 2);
  const n1 = tileNoise(qx, qy, w, h, 16, seed);
  const n2 = tileNoise(qx, qy, w, h, 8, seed + 23);
  const n3 = hash2(qx, qy, seed + 61);
  const streak = tileNoise(qx, Math.floor(qy / 2), w, h, 8, seed + 77) * 0.12;
  const m = Math.min(1, n1 * 0.52 + n2 * 0.30 + n3 * 0.18 + streak);
  const dark = [72, 74, 76];
  const mid = [116, 118, 119];
  const hi = [152, 154, 152];
  let c = m < 0.5 ? mixCol(dark, mid, m / 0.5) : mixCol(mid, hi, (m - 0.5) / 0.5);
  // Small orange rust specks on weathered steel (matches Sheet 2)
  if (n1 > 0.76 && n2 > 0.62) c = mixCol(c, [142, 72, 34], 0.65);
  const micro = (hash2(x, y, seed + 109) - 0.5) * 10;
  return [(c[0] + micro) * brighten, (c[1] + micro) * brighten, (c[2] + micro) * brighten, 255];
}

function sampleIron(x, y, w, h, seed = 43, brighten = 1.0) {
  const qx = x - (x % 2);
  const qy = y - (y % 2);
  const n1 = tileNoise(qx, qy, w, h, 16, seed);
  const n2 = tileNoise(qx, qy, w, h, 8, seed + 31);
  const n3 = hash2(qx, qy, seed + 71);
  const m = n1 * 0.55 + n2 * 0.30 + n3 * 0.15;
  // Darkened oiled iron so cream/bone text always has strong contrast!
  const deep = [28, 24, 22];
  const mid = [46, 40, 37];
  const hi = [64, 56, 51];
  let c = m < 0.5 ? mixCol(deep, mid, m / 0.5) : mixCol(mid, hi, (m - 0.5) / 0.5);
  // Subtle warm oxidation edge flecks
  if (n1 > 0.79 && n2 > 0.65) c = mixCol(c, [96, 52, 28], 0.45);
  const micro = (hash2(x, y, seed + 131) - 0.5) * 8;
  return [(c[0] + micro) * brighten, (c[1] + micro) * brighten, (c[2] + micro) * brighten, 255];
}

if (!fs.existsSync(path.join(OUT, 'tex-rust.png'))) {
  writePng('tex-rust.png', 64, 64, makeTex(64, 64, (x, y, w, h) => sampleRust(x, y, w, h, 11)));
}
writePng('tex-steel.png', 64, 64, makeTex(64, 64, (x, y, w, h) => sampleSteel(x, y, w, h, 29)));
writePng('tex-iron.png', 64, 64, makeTex(64, 64, (x, y, w, h) => sampleIron(x, y, w, h, 43)));

// --- Helper: Draw beveled riveted plate ---
function drawRivet(buf, w, h, cx, cy, style) {
  const pal =
    style === 'rust'
      ? { rim: [52, 20, 8], mid: [176, 102, 54], hi: [242, 186, 128] }
      : style === 'steel'
        ? { rim: [30, 32, 34], mid: [154, 156, 158], hi: [224, 226, 224] }
        : { rim: [14, 11, 10], mid: [108, 98, 90], hi: [168, 152, 138] };
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d > 3) continue;
      if (d === 3 || dx === 2 || dy === 2) setPx(buf, w, h, cx + dx, cy + dy, ...pal.rim);
      else if (dx <= -1 && dy <= -1) setPx(buf, w, h, cx + dx, cy + dy, ...pal.hi);
      else setPx(buf, w, h, cx + dx, cy + dy, ...pal.mid);
    }
  }
}

function makePlate(w, h, style, opts = {}) {
  const { rivets = true, recessedCenter = false, darkenCenter = 0, brighten = 1.0, activeGlow = false } = opts;
  const buf = Buffer.alloc(w * h * 4);
  const sampler = style === 'rust' ? sampleRust : style === 'steel' ? sampleSteel : sampleIron;
  const border =
    style === 'rust'
      ? { out: [26, 11, 4], hi: [224, 132, 72], lo: [78, 30, 12] }
      : style === 'steel'
        ? { out: [18, 18, 20], hi: [194, 196, 196], lo: [58, 60, 62] }
        : { out: [14, 11, 10], hi: [102, 86, 74], lo: [26, 21, 19] };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Slightly chamfer 1px outer corners
      if ((x === 0 || x === w - 1) && (y === 0 || y === h - 1)) continue;
      const [r, g, b] = sampler(x, y, 64, 64, style === 'rust' ? 11 : style === 'steel' ? 29 : 43, brighten);
      setPx(buf, w, h, x, y, r, g, b, 255);

      // Subtle vertical bevel lighting
      const grad = (1 - y / Math.max(1, h - 1)) * 0.14 - 0.08;
      if (grad > 0) blendPx(buf, w, h, x, y, 255, 232, 204, grad * 255);
      else blendPx(buf, w, h, x, y, 0, 0, 0, (-grad) * 255);

      if (darkenCenter > 0 && x >= 4 && x < w - 4 && y >= 4 && y < h - 4) {
        blendPx(buf, w, h, x, y, 12, 9, 8, darkenCenter * 255);
      }
      if (recessedCenter && x >= 4 && x < w - 4 && y >= 4 && y < h - 4) {
        blendPx(buf, w, h, x, y, 10, 8, 7, 175);
        if (x === 4 || y === 4) blendPx(buf, w, h, x, y, 0, 0, 0, 170);
        if (x === w - 5 || y === h - 5) blendPx(buf, w, h, x, y, 220, 185, 150, 45);
      }
    }
  }

  // Crisp pixel-art border frame
  for (let x = 1; x < w - 1; x++) {
    setPx(buf, w, h, x, 0, ...border.out);
    setPx(buf, w, h, x, h - 1, ...border.out);
    setPx(buf, w, h, x, 1, ...border.hi);
    setPx(buf, w, h, x, 2, ...(activeGlow ? [246, 170, 96] : border.hi));
    setPx(buf, w, h, x, h - 2, ...border.lo);
  }
  for (let y = 1; y < h - 1; y++) {
    setPx(buf, w, h, 0, y, ...border.out);
    setPx(buf, w, h, w - 1, y, ...border.out);
    setPx(buf, w, h, 1, y, ...border.hi);
    setPx(buf, w, h, w - 2, y, ...border.lo);
  }
  if (rivets && w >= 24 && h >= 20) {
    const off = Math.min(5, Math.floor(Math.min(w, h) / 4));
    drawRivet(buf, w, h, off, off, style);
    drawRivet(buf, w, h, w - 1 - off, off, style);
    drawRivet(buf, w, h, off, h - 1 - off, style);
    drawRivet(buf, w, h, w - 1 - off, h - 1 - off, style);
  }
  return buf;
}

// HUD strips & plates
writePng('hud-strip-iron.png', 192, 36, makePlate(192, 36, 'iron', { rivets: true, darkenCenter: 0.42 }));
writePng('hud-strip-rust.png', 192, 36, makePlate(192, 36, 'rust', { rivets: true, darkenCenter: 0.36 }));
writePng('hud-plate-steel.png', 128, 36, makePlate(128, 36, 'steel', { rivets: true, darkenCenter: 0.25 }));

// Compass frame with center orange notch
{
  const buf = makePlate(380, 40, 'iron', { rivets: true, darkenCenter: 0.48 });
  // Thin top/bottom steel trim rails
  for (let x = 2; x < 378; x++) {
    blendPx(buf, 380, 40, x, 3, 180, 178, 172, 130);
    blendPx(buf, 380, 40, x, 36, 120, 118, 114, 110);
  }
  // Center amber compass notch triangle
  for (let dy = 0; dy < 7; dy++) {
    for (let dx = -dy; dx <= dy; dx++) {
      setPx(buf, 380, 40, 190 + dx, 7 - dy, dy === 6 ? 255 : 224, dy === 6 ? 196 : 112, dy === 6 ? 128 : 48, 255);
    }
  }
  writePng('hud-compass-frame.png', 380, 40, buf);
}
writePng('hud-ne-badge.png', 64, 28, makePlate(64, 28, 'steel', { rivets: true, darkenCenter: 0.42 }));

// Utility tiles
writePng('hud-tile-iron.png', 40, 40, makePlate(40, 40, 'iron', { rivets: true, darkenCenter: 0.22 }));
writePng('hud-tile-steel.png', 40, 40, makePlate(40, 40, 'steel', { rivets: true, darkenCenter: 0.16 }));
writePng('hud-tile-rust.png', 40, 40, makePlate(40, 40, 'rust', { rivets: true, brighten: 1.04 }));

// Hotbar / inventory slots
writePng('hud-slot-dark.png', 52, 52, makePlate(52, 52, 'iron', { rivets: false, recessedCenter: true }));
writePng('hud-slot-active.png', 52, 52, makePlate(52, 52, 'rust', { rivets: true, recessedCenter: true, brighten: 1.12, activeGlow: true }));

// Gauge track & textured fills
{
  const buf = makePlate(128, 16, 'iron', { rivets: false, recessedCenter: true, darkenCenter: 0.55 });
  writePng('hud-bar-track.png', 128, 16, buf);
}
function makeBarFill(name, cDark, cMid, cHi, seed) {
  const w = 64, h = 16;
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = tileNoise(x - (x % 2), y - (y % 2), w, h, 8, seed) * 0.6 + hash2(x, y, seed + 13) * 0.4;
      let c = y < 5 ? mixCol(cMid, cHi, 0.55) : y > h - 4 ? mixCol(cDark, cMid, 0.35) : mixCol(cDark, cHi, n * 0.65);
      // Diagonal industrial hazard sheen hint
      if (((x + y) & 15) < 2) c = mixCol(c, [255, 240, 210], 0.08);
      setPx(buf, w, h, x, y, c[0], c[1], c[2], 255);
    }
  }
  writePng(name, w, h, buf);
}
makeBarFill('hud-bar-fill-rust.png', [106, 40, 14], [182, 82, 30], [238, 138, 66], 101);
makeBarFill('hud-bar-fill-hp.png', [38, 78, 34], [86, 148, 64], [142, 202, 98], 102);
makeBarFill('hud-bar-fill-stm.png', [106, 84, 24], [186, 148, 48], [234, 198, 92], 103);
makeBarFill('hud-bar-fill-h2o.png', [34, 72, 102], [68, 132, 174], [118, 186, 224], 104);
makeBarFill('hud-bar-fill-kcal.png', [104, 56, 20], [188, 106, 38], [236, 158, 78], 105);
makeBarFill('hud-bar-fill-rad.png', [96, 24, 22], [174, 48, 40], [228, 86, 72], 106);

// Buttons & Tabs (matching Sheet 1 & Sheet 3)
writePng('btn-rust.png', 128, 36, makePlate(128, 36, 'rust', { rivets: true, darkenCenter: 0.22 }));
writePng('btn-rust-hover.png', 128, 36, makePlate(128, 36, 'rust', { rivets: true, brighten: 1.18, activeGlow: true }));
writePng('btn-steel.png', 128, 36, makePlate(128, 36, 'steel', { rivets: true, darkenCenter: 0.26 }));
writePng('btn-iron.png', 128, 36, makePlate(128, 36, 'iron', { rivets: true, darkenCenter: 0.34 }));
writePng('tab-active.png', 96, 34, makePlate(96, 34, 'rust', { rivets: true, brighten: 1.06, activeGlow: true, darkenCenter: 0.14 }));
writePng('tab-idle.png', 96, 34, makePlate(96, 34, 'iron', { rivets: true, darkenCenter: 0.35 }));

// Panel L-corner brackets (rust & steel)
function makeCorner(name, style) {
  const s = 24;
  const buf = Buffer.alloc(s * s * 4);
  const plate = makePlate(s, s, style, { rivets: false });
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      if (x < 9 || y < 9) {
        const i = (y * s + x) * 4;
        setPx(buf, s, s, x, y, plate[i], plate[i + 1], plate[i + 2], plate[i + 3]);
      }
    }
  }
  // Inner crisp outline
  for (let x = 8; x < s; x++) setPx(buf, s, s, x, 8, 16, 10, 6, 255);
  for (let y = 8; y < s; y++) setPx(buf, s, s, 8, y, 16, 10, 6, 255);
  drawRivet(buf, s, s, 4, 4, style);
  drawRivet(buf, s, s, 18, 4, style);
  drawRivet(buf, s, s, 4, 18, style);
  writePng(name, s, s, buf);
}
makeCorner('panel-corner-rust.png', 'rust');
makeCorner('panel-corner-steel.png', 'steel');

// Pixel-art Body Doll sprites (matching Sheet 2)
function makeDoll(name, cDark, cMid, cHi) {
  const w = 32, h = 48;
  const buf = Buffer.alloc(w * h * 4);
  const rect = (x0, y0, rw, rh) => {
    for (let y = y0; y < y0 + rh; y++) {
      for (let x = x0; x < x0 + rw; x++) {
        const edge = x === x0 || x === x0 + rw - 1 || y === y0 || y === y0 + rh - 1;
        const hi = x === x0 + 1 || y === y0 + 1;
        const col = edge ? [14, 12, 10] : hi ? cHi : y > y0 + rh - 3 ? cDark : cMid;
        setPx(buf, w, h, x, y, col[0], col[1], col[2], 255);
      }
    }
  };
  rect(11, 2, 10, 10);  // Head
  rect(9, 13, 14, 13);  // Torso
  rect(4, 14, 5, 13);   // Left arm
  rect(23, 14, 5, 13);  // Right arm
  rect(10, 27, 5, 17);  // Left leg
  rect(17, 27, 5, 17);  // Right leg
  writePng(name, w, h, buf);
}
makeDoll('hud-doll-healthy.png', [48, 92, 42], [92, 152, 70], [136, 198, 102]);
makeDoll('hud-doll-warn.png', [118, 76, 22], [198, 138, 46], [238, 188, 96]);
makeDoll('hud-doll-crit.png', [102, 24, 22], [178, 48, 38], [228, 92, 76]);

console.log(`Generated ${fs.readdirSync(OUT_DIR).length} UI assets in ${OUT_DIR}`);
