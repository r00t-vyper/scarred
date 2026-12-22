/**
 * Procedural Minecraft-style 3/4 Isometric Diagonal Model Icon Generator.
 *
 * Generates crisp 40×40 nearest-neighbor isometric PNG data URLs for:
 * - Blocks (projects the real block texture tile onto skewed top/left/right faces with directional shading!)
 * - 1×1×4 Doors (tall framed door slab with handle & cross-bracing)
 * - 2×2 Trapdoors (flat hinged floor hatch with iron strap hinges & pull ring)
 * - Furniture (beds, couches, tables, dressers, crates, lockers, display cases, barrels, benches)
 * - Vehicles (bicycle, moped, kayak, pickup truck, sedan, ambulance, crashed bush plane)
 *
 * Cached by UID so tab switches and scrolling incur zero repeated canvas work.
 */

export type IsoShapeKind =
  | 'block'
  | 'slab'
  | 'stairs'
  | 'door_pine'
  | 'door_iron'
  | 'door_vault'
  | 'trapdoor_wood'
  | 'trapdoor_vault'
  | 'vehicle_bicycle'
  | 'vehicle_moped'
  | 'vehicle_kayak'
  | 'vehicle_pickup'
  | 'vehicle_sedan'
  | 'vehicle_ambulance'
  | 'vehicle_couch'
  | 'prop_plane'
  | 'prop_tent'
  | 'prop_lamp'
  | 'prop_sign'
  | 'furn_bed'
  | 'furn_couch'
  | 'furn_table'
  | 'furn_crate'
  | 'furn_locker'
  | 'furn_barrel'
  | 'furn_guncase'
  | 'furn_dresser'
  | 'furn_shelf'
  | 'furn_bench';

const ISO_CACHE = new Map<string, string>();
const IMG_CACHE = new Map<string, HTMLImageElement>();
const TILE_CANVAS_CACHE = new Map<string, HTMLCanvasElement>();
const READY_LISTENERS = new Set<() => void>();
let readyNotifyQueued = false;

export function registerTilePreviewCanvas(dataUrl: string, canvas: HTMLCanvasElement): void {
  if (!dataUrl || !canvas) return;
  TILE_CANVAS_CACHE.set(dataUrl, canvas);
}

const PENDING_PREWARM = new Map<string, Set<IsoItemStyle>>();

export function prewarmIsometricItemIcons(
  items: ReadonlyArray<{ srcUrl: string; style?: IsoItemStyle }>,
): void {
  if (typeof document === 'undefined') return;
  for (const item of items) {
    if (!item.srcUrl) continue;
    const style = item.style ?? 'item';
    const key = `${style}|${item.srcUrl}`;
    if (ISO_ITEM_CACHE.has(key)) continue;
    const img = getOrLoadCachedImage(item.srcUrl);
    if (img.complete && img.naturalWidth > 0) {
      getIsometricItemIconUrl(item.srcUrl, style);
    } else {
      let set = PENDING_PREWARM.get(item.srcUrl);
      if (!set) {
        set = new Set<IsoItemStyle>();
        PENDING_PREWARM.set(item.srcUrl, set);
      }
      set.add(style);
    }
  }
}

function scheduleIsoReadyNotify(): void {
  if (readyNotifyQueued || READY_LISTENERS.size === 0) return;
  readyNotifyQueued = true;
  const flush = () => {
    readyNotifyQueued = false;
    for (const cb of READY_LISTENERS) {
      try {
        cb();
      } catch {
        // Ignore individual listener errors
      }
    }
  };
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(flush);
  } else {
    setTimeout(flush, 16);
  }
}

export function subscribeIsoIconReady(cb: () => void): () => void {
  READY_LISTENERS.add(cb);
  return () => {
    READY_LISTENERS.delete(cb);
  };
}

function getOrLoadCachedImage(url: string): HTMLImageElement {
  let img = IMG_CACHE.get(url);
  if (!img) {
    img = new Image();
    img.onload = () => {
      const pending = PENDING_PREWARM.get(url);
      if (pending) {
        PENDING_PREWARM.delete(url);
        for (const style of pending) {
          getIsometricItemIconUrl(url, style);
        }
      }
      scheduleIsoReadyNotify();
    };
    img.onerror = () => {
      PENDING_PREWARM.delete(url);
      scheduleIsoReadyNotify();
    };
    img.src = url;
    IMG_CACHE.set(url, img);
  }
  return img;
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return '#7c7064';
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

/**
 * Draw an isometric 3D box centered at (cx, cy) with half-width (hx), half-depth (hz), height (hy).
 * Uses classic 2:1 pixel-art isometric projection.
 */
function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  wx: number,
  wy: number,
  wz: number,
  baseHex: string,
  topHex?: string,
  leftHex?: string,
  rightHex?: string,
  stroke = '#15100c',
): void {
  const xX = 0.866 * wx;
  const xY = 0.48 * wx;
  const zX = -0.866 * wz;
  const zY = 0.48 * wz;

  const p0 = [cx - xX * 0.5 - zX * 0.5, cy - wy * 0.5 - xY * 0.5 - zY * 0.5]; // back-top
  const p1 = [p0[0] + xX, p0[1] + xY]; // right-top
  const p2 = [p1[0] + zX, p1[1] + zY]; // front-top
  const p3 = [p0[0] + zX, p0[1] + zY]; // left-top

  const b1 = [p1[0], p1[1] + wy]; // right-bottom
  const b2 = [p2[0], p2[1] + wy]; // front-bottom
  const b3 = [p3[0], p3[1] + wy]; // left-bottom

  // Top face
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.lineTo(p3[0], p3[1]);
  ctx.closePath();
  ctx.fillStyle = topHex ?? shadeHex(baseHex, 1.16);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Left face (facing viewer-left)
  ctx.beginPath();
  ctx.moveTo(p3[0], p3[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.lineTo(b2[0], b2[1]);
  ctx.lineTo(b3[0], b3[1]);
  ctx.closePath();
  ctx.fillStyle = leftHex ?? shadeHex(baseHex, 0.88);
  ctx.fill();
  ctx.stroke();

  // Right face (facing viewer-right, shaded)
  ctx.beginPath();
  ctx.moveTo(p2[0], p2[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.lineTo(b1[0], b1[1]);
  ctx.lineTo(b2[0], b2[1]);
  ctx.closePath();
  ctx.fillStyle = rightHex ?? shadeHex(baseHex, 0.62);
  ctx.fill();
  ctx.stroke();
}

function drawIsoCubeFromTexture(
  ctx: CanvasRenderingContext2D,
  src: HTMLImageElement | HTMLCanvasElement,
  size: number,
): boolean {
  const isCanvas = typeof HTMLCanvasElement !== 'undefined' && src instanceof HTMLCanvasElement;
  if (!isCanvas) {
    const img = src as HTMLImageElement;
    if (!img.complete || img.naturalWidth === 0) return false;
  }
  ctx.imageSmoothingEnabled = false;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.34;
  const rx = r * 0.92;
  const ry = r * 0.52;
  const h = r * 1.05;

  const top = [cx, cy - h * 0.45 - ry];
  const right = [cx + rx, cy - h * 0.45];
  const mid = [cx, cy - h * 0.45 + ry];
  const left = [cx - rx, cy - h * 0.45];
  const botRight = [right[0], right[1] + h];
  const botMid = [mid[0], mid[1] + h];
  const botLeft = [left[0], left[1] + h];

  const tw = isCanvas ? src.width : (src as HTMLImageElement).naturalWidth;
  const th = isCanvas ? src.height : (src as HTMLImageElement).naturalHeight;
  const img = src;

  // TOP face affine warp
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(top[0], top[1]);
  ctx.lineTo(right[0], right[1]);
  ctx.lineTo(mid[0], mid[1]);
  ctx.lineTo(left[0], left[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(
    (right[0] - top[0]) / tw,
    (right[1] - top[1]) / tw,
    (left[0] - top[0]) / th,
    (left[1] - top[1]) / th,
    top[0],
    top[1],
  );
  ctx.drawImage(img, 0, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,248,232,0.10)';
  ctx.beginPath();
  ctx.moveTo(top[0], top[1]);
  ctx.lineTo(right[0], right[1]);
  ctx.lineTo(mid[0], mid[1]);
  ctx.lineTo(left[0], left[1]);
  ctx.closePath();
  ctx.fill();

  // LEFT face affine warp
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(left[0], left[1]);
  ctx.lineTo(mid[0], mid[1]);
  ctx.lineTo(botMid[0], botMid[1]);
  ctx.lineTo(botLeft[0], botLeft[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(
    (mid[0] - left[0]) / tw,
    (mid[1] - left[1]) / tw,
    0,
    h / th,
    left[0],
    left[1],
  );
  ctx.drawImage(img, 0, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.moveTo(left[0], left[1]);
  ctx.lineTo(mid[0], mid[1]);
  ctx.lineTo(botMid[0], botMid[1]);
  ctx.lineTo(botLeft[0], botLeft[1]);
  ctx.closePath();
  ctx.fill();

  // RIGHT face affine warp (darker shadow face)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(mid[0], mid[1]);
  ctx.lineTo(right[0], right[1]);
  ctx.lineTo(botRight[0], botRight[1]);
  ctx.lineTo(botMid[0], botMid[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(
    (right[0] - mid[0]) / tw,
    (right[1] - mid[1]) / tw,
    0,
    h / th,
    mid[0],
    mid[1],
  );
  ctx.drawImage(img, 0, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.moveTo(mid[0], mid[1]);
  ctx.lineTo(right[0], right[1]);
  ctx.lineTo(botRight[0], botRight[1]);
  ctx.lineTo(botMid[0], botMid[1]);
  ctx.closePath();
  ctx.fill();

  // Crisp pixel-art dark outline
  ctx.strokeStyle = '#120d0a';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(top[0], top[1]);
  ctx.lineTo(right[0], right[1]);
  ctx.lineTo(botRight[0], botRight[1]);
  ctx.lineTo(botMid[0], botMid[1]);
  ctx.lineTo(botLeft[0], botLeft[1]);
  ctx.lineTo(left[0], left[1]);
  ctx.closePath();
  ctx.stroke();

  return true;
}

/**
 * Helper to affine-warp a cropped region (su, sv, sw, sh in [0..1]) of a tile texture onto an arbitrary parallelogram.
 */
function drawWarpedQuad(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  tw: number,
  th: number,
  p0: readonly [number, number], // top-left
  p1: readonly [number, number], // top-right
  p3: readonly [number, number], // bottom-left
  su: number,
  sv: number,
  sw: number,
  sh: number,
  overlay?: string,
): void {
  const p2: [number, number] = [p1[0] + (p3[0] - p0[0]), p1[1] + (p3[1] - p0[1])];
  const srcW = Math.max(1, sw * tw);
  const srcH = Math.max(1, sh * th);
  const srcX = su * tw;
  const srcY = sv * th;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.lineTo(p3[0], p3[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(
    (p1[0] - p0[0]) / srcW,
    (p1[1] - p0[1]) / srcW,
    (p3[0] - p0[0]) / srcH,
    (p3[1] - p0[1]) / srcH,
    p0[0] - ((p1[0] - p0[0]) / srcW) * srcX - ((p3[0] - p0[0]) / srcH) * srcY,
    p0[1] - ((p1[1] - p0[1]) / srcW) * srcX - ((p3[1] - p0[1]) / srcH) * srcY,
  );
  ctx.drawImage(img, 0, 0);
  ctx.restore();
  if (overlay) {
    ctx.fillStyle = overlay;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Draw a crisp Minecraft-style half-height isometric slab using the actual block texture.
 */
function drawIsoSlabFromTexture(
  ctx: CanvasRenderingContext2D,
  src: HTMLImageElement | HTMLCanvasElement,
  size: number,
): boolean {
  const isCanvas = typeof HTMLCanvasElement !== 'undefined' && src instanceof HTMLCanvasElement;
  if (!isCanvas) {
    const img = src as HTMLImageElement;
    if (!img.complete || img.naturalWidth === 0) return false;
  }
  ctx.imageSmoothingEnabled = false;
  const tw = isCanvas ? src.width : (src as HTMLImageElement).naturalWidth;
  const th = isCanvas ? src.height : (src as HTMLImageElement).naturalHeight;

  const cx = size * 0.5;
  const r = size * 0.34;
  const rx = r * 0.92;
  const ry = r * 0.52;
  const fullH = r * 1.05;
  const slabH = fullH * 0.5;
  const cy = size * 0.5 + fullH * 0.25;

  const top: [number, number] = [cx, cy - slabH * 0.5 - ry];
  const right: [number, number] = [cx + rx, cy - slabH * 0.5];
  const mid: [number, number] = [cx, cy - slabH * 0.5 + ry];
  const left: [number, number] = [cx - rx, cy - slabH * 0.5];
  const botRight: [number, number] = [right[0], right[1] + slabH];
  const botMid: [number, number] = [mid[0], mid[1] + slabH];
  const botLeft: [number, number] = [left[0], left[1] + slabH];

  // Top face (full tile)
  drawWarpedQuad(ctx, src, tw, th, top, right, left, 0, 0, 1, 1, 'rgba(255,248,232,0.12)');
  // Left face (bottom half of tile)
  drawWarpedQuad(ctx, src, tw, th, left, mid, botLeft, 0, 0.5, 1, 0.5, 'rgba(0,0,0,0.16)');
  // Right face (bottom half of tile, shaded)
  drawWarpedQuad(ctx, src, tw, th, mid, right, botMid, 0, 0.5, 1, 0.5, 'rgba(0,0,0,0.38)');

  // Outer pixel-art outline
  ctx.strokeStyle = '#120d0a';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(top[0], top[1]);
  ctx.lineTo(right[0], right[1]);
  ctx.lineTo(botRight[0], botRight[1]);
  ctx.lineTo(botMid[0], botMid[1]);
  ctx.lineTo(botLeft[0], botLeft[1]);
  ctx.lineTo(left[0], left[1]);
  ctx.closePath();
  ctx.stroke();

  // Subtle top-edge highlight crease
  ctx.strokeStyle = 'rgba(255,244,224,0.22)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(left[0] + 0.5, left[1] + 0.5);
  ctx.lineTo(mid[0], mid[1] + 0.5);
  ctx.lineTo(right[0] - 0.5, right[1] + 0.5);
  ctx.stroke();

  return true;
}

/**
 * Draw a crisp Minecraft-style stepped L-shaped isometric stairs block using the actual block texture.
 * High riser sits along the back-left edge so the step clearly descends toward the viewer-right/front.
 */
function drawIsoStairsFromTexture(
  ctx: CanvasRenderingContext2D,
  src: HTMLImageElement | HTMLCanvasElement,
  size: number,
): boolean {
  const isCanvas = typeof HTMLCanvasElement !== 'undefined' && src instanceof HTMLCanvasElement;
  if (!isCanvas) {
    const img = src as HTMLImageElement;
    if (!img.complete || img.naturalWidth === 0) return false;
  }
  ctx.imageSmoothingEnabled = false;
  const tw = isCanvas ? src.width : (src as HTMLImageElement).naturalWidth;
  const th = isCanvas ? src.height : (src as HTMLImageElement).naturalHeight;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.34;
  const rx = r * 0.92;
  const ry = r * 0.52;
  const h = r * 1.05;

  // Isometric basis vectors: u goes from top->right (+rx, +ry), v goes from top->left (-rx, +ry), y goes down
  const baseTop: [number, number] = [cx, cy - h * 0.45 - ry];
  const pt = (u: number, v: number, yUp: number): [number, number] => [
    baseTop[0] + u * rx - v * rx,
    baseTop[1] + u * ry + v * ry + (1 - yUp) * h,
  ];

  // Lower step spans u:[0..1], v:[0..1], y:[0..0.5]
  // Upper riser spans u:[0..0.5], v:[0..1], y:[0.5..1.0] (high back-left block, steps down along +u)
  // Draw back-to-front:
  // 1) Upper step top face (u:0..0.5, v:0..1, y=1)
  drawWarpedQuad(ctx, src, tw, th, pt(0, 0, 1), pt(0.5, 0, 1), pt(0, 1, 1), 0, 0, 0.5, 1, 'rgba(255,248,232,0.14)');
  // 2) Upper step front riser face (facing +u / viewer-right, u=0.5, v:0..1, y:0.5..1)
  drawWarpedQuad(ctx, src, tw, th, pt(0.5, 1, 1), pt(0.5, 0, 1), pt(0.5, 1, 0.5), 0, 0, 1, 0.5, 'rgba(0,0,0,0.40)');
  // 3) Lower step tread face (u:0.5..1, v:0..1, y=0.5)
  drawWarpedQuad(ctx, src, tw, th, pt(0.5, 0, 0.5), pt(1, 0, 0.5), pt(0.5, 1, 0.5), 0.5, 0, 0.5, 1, 'rgba(255,248,232,0.06)');
  // 4) Left side full L-face (v=1): bottom half (u:0..1, y:0..0.5) + upper-left half (u:0..0.5, y:0.5..1)
  drawWarpedQuad(ctx, src, tw, th, pt(0, 1, 1), pt(0.5, 1, 1), pt(0, 1, 0.5), 0, 0, 0.5, 0.5, 'rgba(0,0,0,0.15)');
  drawWarpedQuad(ctx, src, tw, th, pt(0, 1, 0.5), pt(1, 1, 0.5), pt(0, 1, 0), 0, 0.5, 1, 0.5, 'rgba(0,0,0,0.18)');
  // 5) Right side lower face (facing +u / viewer-right, u=1, v:0..1, y:0..0.5)
  drawWarpedQuad(ctx, src, tw, th, pt(1, 1, 0.5), pt(1, 0, 0.5), pt(1, 1, 0), 0, 0.5, 1, 0.5, 'rgba(0,0,0,0.42)');

  // Outer silhouette outline
  const sil: Array<[number, number]> = [
    pt(0, 0, 1),
    pt(0.5, 0, 1),
    pt(0.5, 0, 0.5),
    pt(1, 0, 0.5),
    pt(1, 0, 0),
    pt(1, 1, 0),
    pt(0, 1, 0),
    pt(0, 1, 1),
  ];
  ctx.strokeStyle = '#120d0a';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(sil[0][0], sil[0][1]);
  for (let i = 1; i < sil.length; i++) ctx.lineTo(sil[i][0], sil[i][1]);
  ctx.closePath();
  ctx.stroke();

  // Inner step crease for instant readability
  ctx.strokeStyle = 'rgba(18,13,10,0.72)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(pt(0.5, 0, 0.5)[0], pt(0.5, 0, 0.5)[1]);
  ctx.lineTo(pt(0.5, 1, 0.5)[0], pt(0.5, 1, 0.5)[1]);
  ctx.lineTo(pt(0.5, 1, 1)[0], pt(0.5, 1, 1)[1]);
  ctx.stroke();

  // Crisp subtle edge highlight on both step noses
  ctx.strokeStyle = 'rgba(255,244,224,0.22)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(pt(0.5, 0, 1)[0], pt(0.5, 0, 1)[1]);
  ctx.lineTo(pt(0.5, 1, 1)[0], pt(0.5, 1, 1)[1]);
  ctx.moveTo(pt(1, 0, 0.5)[0], pt(1, 0, 0.5)[1]);
  ctx.lineTo(pt(1, 1, 0.5)[0], pt(1, 1, 0.5)[1]);
  ctx.stroke();

  return true;
}

function drawIsoSpecialModel(ctx: CanvasRenderingContext2D, kind: IsoShapeKind, baseHex?: string): void {
  const col = baseHex || '#7d6247';
  switch (kind) {
    case 'slab':
      drawIsoBox(ctx, 20, 25, 16, 7.5, 16, col);
      break;
    case 'stairs':
      drawIsoBox(ctx, 20, 25, 16, 7.5, 16, col);
      drawIsoBox(ctx, 16.5, 17.5, 8, 7.5, 16, col);
      break;
    case 'door_pine':
      drawIsoBox(ctx, 20, 21, 13, 27, 4, '#8b5e35', '#b07b4a', '#7c512c', '#54341b');
      // Brass handle & planks
      ctx.fillStyle = '#d9b158';
      ctx.fillRect(22, 21, 3, 2);
      ctx.fillStyle = '#3f2814';
      ctx.fillRect(15, 13, 9, 1);
      ctx.fillRect(15, 25, 9, 1);
      break;
    case 'door_iron':
      drawIsoBox(ctx, 20, 21, 13, 27, 4, '#5e646a', '#8d949b', '#555b61', '#383d42');
      ctx.fillStyle = '#25282b';
      ctx.fillRect(14, 15, 10, 2);
      ctx.fillRect(14, 24, 10, 2);
      ctx.fillStyle = '#d48a42';
      ctx.fillRect(22, 20, 3, 3);
      break;
    case 'door_vault':
      drawIsoBox(ctx, 20, 21, 15, 27, 6, '#585c52', '#82877a', '#4d5148', '#33362f');
      // Vault wheel lock
      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(20, 21, 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e07a3e';
      ctx.fillRect(19, 19, 2, 4);
      break;
    case 'trapdoor_wood':
      drawIsoBox(ctx, 20, 22, 18, 5, 18, '#8d5f35', '#a67446', '#6b4523', '#4b2f17');
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(13, 19, 4, 2);
      ctx.fillRect(22, 15, 4, 2);
      ctx.fillStyle = '#d4b06a';
      ctx.fillRect(19, 20, 3, 2);
      break;
    case 'trapdoor_vault':
      drawIsoBox(ctx, 20, 22, 18, 6, 18, '#5b6157', '#7b8275', '#444a42', '#2f342d');
      ctx.strokeStyle = '#e09a42';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(20, 20, 3.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'vehicle_bicycle':
      // Wheels + diamond steel frame in diagonal isometric view
      ctx.strokeStyle = '#1b1d1f';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(12, 27, 5, 6, -0.15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(27, 22, 5, 6, -0.15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#c85c28';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, 27);
      ctx.lineTo(19, 19);
      ctx.lineTo(25, 17);
      ctx.lineTo(27, 22);
      ctx.moveTo(19, 19);
      ctx.lineTo(20, 26);
      ctx.lineTo(12, 27);
      ctx.stroke();
      ctx.fillStyle = '#1c1816';
      ctx.fillRect(16, 16, 5, 2);
      ctx.fillRect(23, 13, 5, 2);
      break;
    case 'vehicle_moped':
      // Chunky isometric scooter/moped
      drawIsoBox(ctx, 20, 24, 18, 8, 8, '#b84b26', '#df7648', '#963b1c', '#692813');
      drawIsoBox(ctx, 25, 18, 5, 10, 7, '#a84222', '#df7648', '#873318', '#5c2210');
      drawIsoBox(ctx, 14, 19, 9, 4, 7, '#2f2926', '#4a433e', '#26211e', '#1a1614');
      ctx.fillStyle = '#141416';
      ctx.beginPath();
      ctx.arc(12, 29, 4, 0, Math.PI * 2);
      ctx.arc(28, 25, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d9dee2';
      ctx.fillRect(11, 28, 2, 2);
      ctx.fillRect(27, 24, 2, 2);
      break;
    case 'vehicle_kayak':
      // Long orange/rust tandem kayak tilted diagonally
      ctx.save();
      ctx.translate(20, 22);
      ctx.rotate(-0.42);
      ctx.fillStyle = '#d46c2a';
      ctx.strokeStyle = '#17100c';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1c1816';
      ctx.beginPath();
      ctx.ellipse(-4.5, 0, 3.8, 2.8, 0, 0, Math.PI * 2);
      ctx.ellipse(4.5, 0, 3.8, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    case 'vehicle_pickup':
      drawIsoBox(ctx, 20, 25, 22, 8, 12, '#436052', '#5b7d6c', '#354d42', '#263830');
      drawIsoBox(ctx, 24, 18, 10, 7, 11, '#84b3c7', '#aed4e2', '#628e9f', '#426573');
      drawIsoBox(ctx, 13, 22, 9, 4, 10, '#2e3432', '#3c4240', '#232826', '#181c1a');
      ctx.fillStyle = '#141416';
      ctx.fillRect(10, 28, 5, 5);
      ctx.fillRect(23, 25, 5, 5);
      break;
    case 'vehicle_sedan':
      drawIsoBox(ctx, 20, 25, 21, 7, 12, '#4d5f73', '#687e96', '#3d4d5e', '#2c3745');
      drawIsoBox(ctx, 20, 19, 12, 6, 10, '#84b3c7', '#a8d1e2', '#628e9f', '#40606e');
      ctx.fillStyle = '#141416';
      ctx.fillRect(11, 28, 5, 5);
      ctx.fillRect(23, 25, 5, 5);
      break;
    case 'vehicle_ambulance':
      drawIsoBox(ctx, 20, 22, 22, 13, 12, '#d8dad2', '#eef0e8', '#b8bab2', '#8e9088');
      ctx.fillStyle = '#b82d26';
      ctx.fillRect(14, 21, 6, 2);
      ctx.fillRect(16, 19, 2, 6);
      ctx.fillStyle = '#3876c9';
      ctx.fillRect(22, 12, 4, 2);
      ctx.fillStyle = '#b82d26';
      ctx.fillRect(18, 12, 4, 2);
      ctx.fillStyle = '#141416';
      ctx.fillRect(11, 28, 5, 5);
      ctx.fillRect(24, 25, 5, 5);
      break;
    case 'vehicle_couch':
    case 'furn_couch':
      drawIsoBox(ctx, 20, 24, 18, 7, 10, '#784836', '#9a624b', '#633a2b', '#47281d');
      drawIsoBox(ctx, 17, 19, 18, 7, 4, '#6b3f2f', '#8d5742', '#573225', '#3d2219');
      break;
    case 'prop_plane':
      ctx.save();
      ctx.translate(20, 22);
      drawIsoBox(ctx, 0, 2, 22, 6, 7, '#a8b0b6', '#cdd4da', '#858e94', '#5f676c');
      drawIsoBox(ctx, 0, -2, 6, 2, 26, '#c85c28', '#e67d47', '#9e4419', '#6e2e10');
      drawIsoBox(ctx, 4, -2, 5, 4, 5, '#8ac4d8', '#b8e2f0', '#609cb2', '#3d6f82');
      ctx.restore();
      break;
    case 'prop_tent':
      ctx.beginPath();
      ctx.moveTo(20, 10);
      ctx.lineTo(31, 27);
      ctx.lineTo(9, 27);
      ctx.closePath();
      ctx.fillStyle = '#8b7e5e';
      ctx.fill();
      ctx.strokeStyle = '#16110c';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(20, 10);
      ctx.lineTo(25, 27);
      ctx.lineTo(15, 27);
      ctx.closePath();
      ctx.fillStyle = '#241c15';
      ctx.fill();
      break;
    case 'prop_lamp':
      ctx.fillStyle = '#2c2f32';
      ctx.fillRect(19, 14, 2, 20);
      ctx.fillRect(16, 32, 8, 3);
      ctx.fillStyle = '#f2b857';
      ctx.fillRect(16, 8, 8, 6);
      ctx.strokeStyle = '#15100c';
      ctx.strokeRect(16, 8, 8, 6);
      break;
    case 'prop_sign':
      ctx.fillStyle = '#5c5f62';
      ctx.fillRect(19, 18, 2, 16);
      ctx.fillStyle = '#d4a632';
      ctx.fillRect(11, 10, 18, 10);
      ctx.strokeStyle = '#16110c';
      ctx.strokeRect(11, 10, 18, 10);
      break;
    case 'furn_bed':
      drawIsoBox(ctx, 20, 24, 18, 6, 12, '#7d5634', '#dfd8c8', '#684628', '#4a301a');
      drawIsoBox(ctx, 14, 20, 5, 4, 10, '#e8e0d0', '#fffaf0', '#cbc2b2', '#a89f8e');
      break;
    case 'furn_table':
      drawIsoBox(ctx, 20, 19, 18, 4, 12, '#8b6239', '#ab7c4d', '#6f4c2a', '#4d341c');
      ctx.fillStyle = '#5c3f23';
      ctx.fillRect(12, 23, 2, 9);
      ctx.fillRect(26, 23, 2, 9);
      ctx.fillRect(19, 26, 2, 8);
      break;
    case 'furn_crate':
      drawIsoBox(ctx, 20, 21, 16, 15, 16, '#8f653a', '#b0804e', '#7a542f', '#52361c');
      ctx.strokeStyle = '#3c2713';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(11, 20);
      ctx.lineTo(20, 31);
      ctx.stroke();
      break;
    case 'furn_locker':
      drawIsoBox(ctx, 20, 20, 13, 22, 10, '#5a6258', '#7d877a', '#4c544a', '#353b34');
      ctx.fillStyle = '#252a24';
      ctx.fillRect(14, 13, 5, 2);
      ctx.fillRect(14, 17, 5, 2);
      ctx.fillStyle = '#d4a442';
      ctx.fillRect(21, 20, 2, 3);
      break;
    case 'furn_barrel':
      drawIsoBox(ctx, 20, 21, 13, 20, 13, '#b89428', '#d9b53e', '#94751c', '#695111');
      ctx.fillStyle = '#241e0d';
      ctx.fillRect(15, 20, 10, 2);
      break;
    case 'furn_guncase':
      drawIsoBox(ctx, 20, 21, 18, 13, 12, '#6d4b2c', '#9ec8d9', '#5a3c22', '#3d2816');
      ctx.fillStyle = '#363b40';
      ctx.fillRect(14, 21, 12, 2);
      break;
    case 'furn_dresser':
      drawIsoBox(ctx, 20, 21, 17, 17, 11, '#845934', '#a67448', '#704a2a', '#4c321c');
      ctx.fillStyle = '#c8a45e';
      ctx.fillRect(16, 18, 4, 1.5);
      ctx.fillRect(16, 22, 4, 1.5);
      ctx.fillRect(16, 26, 4, 1.5);
      break;
    case 'furn_shelf':
      drawIsoBox(ctx, 20, 20, 17, 21, 8, '#7a5230', '#9c6e45', '#614024', '#422a16');
      ctx.fillStyle = '#c84a32';
      ctx.fillRect(13, 15, 4, 4);
      ctx.fillStyle = '#5c9452';
      ctx.fillRect(18, 15, 4, 4);
      ctx.fillStyle = '#d4a442';
      ctx.fillRect(14, 22, 7, 3);
      break;
    case 'furn_bench':
      drawIsoBox(ctx, 20, 20, 19, 6, 12, '#966b3f', '#ba8854', '#7a5531', '#54381f');
      ctx.fillStyle = '#4e351e';
      ctx.fillRect(12, 24, 3, 9);
      ctx.fillRect(25, 24, 3, 9);
      ctx.fillStyle = '#6c7278';
      ctx.fillRect(18, 12, 5, 4);
      break;
    default:
      drawIsoBox(ctx, 20, 21, 16, 15, 16, col);
      break;
  }
}

export function getIsometricModelIconUrl(
  uid: string,
  kind: IsoShapeKind,
  opts?: { tileDataUrl?: string; baseHex?: string },
): string {
  const key = `${uid}|${kind}|${opts?.tileDataUrl ? 'tx' : ''}|${opts?.baseHex ?? ''}`;
  const cached = ISO_CACHE.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const size = 40;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;

  if ((kind === 'block' || kind === 'slab' || kind === 'stairs') && opts?.tileDataUrl) {
    const syncCanvas = TILE_CANVAS_CACHE.get(opts.tileDataUrl);
    const src = syncCanvas ?? getOrLoadCachedImage(opts.tileDataUrl);
    const drew =
      kind === 'slab'
        ? drawIsoSlabFromTexture(ctx, src, size)
        : kind === 'stairs'
          ? drawIsoStairsFromTexture(ctx, src, size)
          : drawIsoCubeFromTexture(ctx, src, size);
    if (!drew) {
      // Fallback immediately while texture decodes (do NOT permanently cache unloaded texture!)
      if (kind === 'slab' || kind === 'stairs') {
        drawIsoSpecialModel(ctx, kind, opts.baseHex ?? '#7d6e60');
      } else {
        drawIsoBox(ctx, 20, 21, 16, 15, 16, opts.baseHex ?? '#7d6e60');
      }
      return canvas.toDataURL();
    }
  } else if (kind === 'block') {
    drawIsoBox(ctx, 20, 21, 16, 15, 16, opts?.baseHex ?? '#7d6e60');
  } else {
    drawIsoSpecialModel(ctx, kind, opts?.baseHex);
  }

  const out = canvas.toDataURL();
  ISO_CACHE.set(key, out);
  return out;
}

export function resolveIsoShapeForModelKind(modelKind: string): IsoShapeKind | null {
  switch (modelKind) {
    case 'pine_door_1x4': return 'door_pine';
    case 'iron_door_1x4': return 'door_iron';
    case 'vault_blast_door_1x4': return 'door_vault';
    case 'wood_trapdoor_2x2': return 'trapdoor_wood';
    case 'vault_trapdoor_2x2': return 'trapdoor_vault';
    case 'bicycle': return 'vehicle_bicycle';
    case 'moped': return 'vehicle_moped';
    case 'kayak': return 'vehicle_kayak';
    case 'couch_vehicle': return 'vehicle_couch';
    case 'broken_pickup': return 'vehicle_pickup';
    case 'broken_sedan': return 'vehicle_sedan';
    case 'broken_ambulance': return 'vehicle_ambulance';
    case 'crashed_plane': return 'prop_plane';
    case 'canvas_tent': return 'prop_tent';
    case 'street_lamp': return 'prop_lamp';
    case 'street_sign': return 'prop_sign';
    case 'bed':
    case 'bedroll': return 'furn_bed';
    case 'couch': return 'furn_couch';
    case 'coffee_table':
    case 'table': return 'furn_table';
    case 'crate':
    case 'luggage':
    case 'footlocker':
    case 'duffle_bag':
    case 'backpack_loot':
    case 'airdrop_pallet':
    case 'distress_cache': return 'furn_crate';
    case 'vault_locker': return 'furn_locker';
    case 'rad_barrel': return 'furn_barrel';
    case 'gun_case': return 'furn_guncase';
    case 'dresser': return 'furn_dresser';
    case 'grocery_shelf':
    case 'ambulance_med':
    case 'bookshelf':
    case 'store_counter': return 'furn_shelf';
    case 'carpentry':
    case 'smithing':
    case 'reloading':
    case 'cooking': return 'furn_bench';
    default: return null;
  }
}

export function resolveIsoShapeForBlockName(name: string): IsoShapeKind {
  const nl = name.toLowerCase();
  if (nl.includes('blast door')) return 'door_vault';
  if (nl.includes('iron door') || nl.includes('steel bunker door')) return 'door_iron';
  if (nl.includes('pine door') || nl.includes('door panel')) return 'door_pine';
  if (nl.includes('vault') && nl.includes('trapdoor')) return 'trapdoor_vault';
  if (nl.includes('trapdoor')) return 'trapdoor_wood';
  if (nl.includes('stair') || /\bsteps\b/.test(nl)) return 'stairs';
  if (nl.includes('half-slab') || nl.includes('entry slab') || nl.includes('curb slab') || /\bslab\b/.test(nl)) {
    return 'slab';
  }
  return 'block';
}

export type IsoItemStyle = 'weapon' | 'food' | 'armor' | 'mod' | 'item';

const ISO_ITEM_CACHE = new Map<string, string>();

/**
 * Renders ANY pixel-art gun, food, armor, attachment, or gear icon as a crisp
 * 40×40 diagonal 3/4 isometric 3D extruded voxel sprite (layered dark depth extrusion
 * + subtle isometric angle + top specular highlight + contact shadow).
 *
 * Returns the original srcUrl immediately while decoding, then caches permanently.
 */
export function getIsometricItemIconUrl(
  srcUrl: string,
  style: IsoItemStyle = 'item',
): string {
  if (!srcUrl || typeof document === 'undefined') return srcUrl;
  const key = `${style}|${srcUrl}`;
  const cached = ISO_ITEM_CACHE.get(key);
  if (cached) return cached;

  const img = getOrLoadCachedImage(srcUrl);
  if (!img.complete || img.naturalWidth === 0) {
    return srcUrl;
  }

  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return srcUrl;
  ctx.imageSmoothingEnabled = false;

  // Per-category isometric tilt/extrusion matching Minecraft/voxel 3D inventory look
  const cfg =
    style === 'weapon'
      ? { angle: -0.32, scaleX: 0.90, scaleY: 0.80, skewY: 0.20, layers: 5, dx: 0.65, dy: 0.85, shadowY: 41 }
      : style === 'armor'
        ? { angle: -0.10, scaleX: 0.88, scaleY: 0.82, skewY: 0.16, layers: 5, dx: 0.65, dy: 0.85, shadowY: 41 }
        : style === 'food'
          ? { angle: -0.16, scaleX: 0.86, scaleY: 0.78, skewY: 0.20, layers: 5, dx: 0.60, dy: 0.88, shadowY: 40 }
          : style === 'mod'
            ? { angle: -0.22, scaleX: 0.86, scaleY: 0.80, skewY: 0.18, layers: 4, dx: 0.65, dy: 0.82, shadowY: 40 }
            : { angle: -0.14, scaleX: 0.86, scaleY: 0.80, skewY: 0.18, layers: 4, dx: 0.60, dy: 0.82, shadowY: 40 };

  const cx = 23;
  const cy = 22;
  const dw = 34;
  const dh = 34;

  // Soft grounded isometric contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.46)';
  ctx.beginPath();
  ctx.ellipse(24, cfg.shadowY, style === 'weapon' ? 16 : 13, 3.8, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Offscreen tinted extrusion pass so darkened side-depth slices render cleanly
  const sliceCanvas = document.createElement('canvas');
  sliceCanvas.width = size;
  sliceCanvas.height = size;
  const sctx = sliceCanvas.getContext('2d')!;
  sctx.imageSmoothingEnabled = false;
  sctx.save();
  sctx.translate(cx, cy);
  sctx.rotate(cfg.angle);
  sctx.transform(cfg.scaleX, cfg.skewY, 0, cfg.scaleY, 0, 0);
  sctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
  sctx.globalCompositeOperation = 'source-atop';
  sctx.fillStyle = 'rgba(14,10,7,0.64)';
  sctx.fillRect(-dw * 0.5, -dh * 0.5, dw, dh);
  sctx.restore();

  // Back-to-front layered 3D thickness extrusion (unmistakably isometric depth!)
  for (let i = cfg.layers; i >= 1; i--) {
    ctx.drawImage(sliceCanvas, i * cfg.dx, i * cfg.dy);
  }

  // Front face crisp sprite with subtle lit top bevel
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(cfg.angle);
  ctx.transform(cfg.scaleX, cfg.skewY, 0, cfg.scaleY, 0, 0);
  ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(255,244,218,0.14)';
  ctx.fillRect(-dw * 0.5, -dh * 0.5, dw, dh * 0.30);
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();

  const out = canvas.toDataURL();
  ISO_ITEM_CACHE.set(key, out);
  return out;
}

export function resolveIsoStyleForItem(item: {
  category?: string;
  weaponCode?: string;
  gearId?: string;
  attachmentId?: string;
  code?: string;
  name?: string;
  meleeId?: string;
}): IsoItemStyle {
  if (item.attachmentId || item.category === 'attachment') return 'mod';
  if (item.weaponCode || item.meleeId || item.category === 'weapon' || item.category === 'melee') return 'weapon';
  if (item.gearId || item.category === 'equipable' || item.category === 'armor') return 'armor';
  const cat = (item.category ?? '').toLowerCase();
  const code = `${item.code ?? ''} ${item.name ?? ''}`.toLowerCase();
  if (
    cat === 'food' ||
    cat === 'drink' ||
    cat === 'mushroom' ||
    cat === 'herb' ||
    /ration|beans|soup|stew|meat|venison|elk|bear|rabbit|boar|fish|jerky|berry|berries|apple|water|soda|tea|coffee|canteen|flatbread|can|broth/.test(code)
  ) {
    return 'food';
  }
  if (/helmet|vest|jacket|pants|boots|pack|bag|mask|respirator|goggle|nvg|hat|beanie|duster|hazmat|armor|plate|kevlar|undersuit/.test(code)) {
    return 'armor';
  }
  if (/wpn_|rifle|shotgun|pistol|revolver|smg|carbine|sniper|bow|crossbow|axe|hatchet|crowbar|machete|bat|pickaxe|shovel|knife|spear/.test(code)) {
    return 'weapon';
  }
  return 'item';
}
