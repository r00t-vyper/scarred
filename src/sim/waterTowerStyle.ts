/**
 * Procedural Water Tower Styling, Auto-Scaled Pixel Text Layout & Walkable Catwalk Colliders
 *
 * Pure deterministic helpers (no Three.js imports) shared by:
 * - worldGen / americanBuildings (placement + climbable voxel ladder column)
 * - propsRenderer (dynamic CanvasTexture + pixelated matching roughness/reflection map)
 * - voxelWorld / gameEngine (solid riser, legs, and walkable catwalk deck colliders)
 */

import type { SolidColliderBox } from './voxelWorld';
import { VOXEL_SIZE } from './voxelWorld';

export interface WaterTowerPalette {
  id: string;
  /** Main painted tank base color */
  tankBase: string;
  /** Secondary upper/lower weathered stripe color */
  tankBand: string;
  /** Rust oxidation blotch primary color */
  rustPrimary: string;
  /** Dark iron rust/grime accent color */
  rustDark: string;
  /** Bowl underside paint color (white-gray riveted steel on reference photo) */
  bowlColor: string;
  /** Roof sheet metal color */
  roofColor: string;
  /** Steel legs / ladder / railing color */
  steelColor: string;
  /** Preferred high-contrast lettering colors */
  textColors: readonly string[];
  /** Base metalness value (0..1) encoded in reflection/metalness map */
  baseMetalness: number;
  /** Base paint roughness (0..1) encoded in matching pixelated roughness map */
  paintRoughness: number;
  /** Rust roughness (0..1) for rough oxidized patches */
  rustRoughness: number;
}

export interface WaterTowerFontStyle {
  id: string;
  family: string;
  weight: string;
  letterSpacingRatio: number;
  outlineWidth: number;
}

export interface WaterTowerStyle {
  palette: WaterTowerPalette;
  font: WaterTowerFontStyle;
  textColor: string;
  outlineColor: string;
  rustIntensity: number; // 0.25..0.85
  texSeed: number;
  uppercase: boolean;
  /** Optional subtitle printed below the town name (e.g. "WYOMING" or "EST. 1954") */
  subtitle: string;
}

export interface WaterTowerTextLayout {
  lines: string[];
  fontSizePx: number;
  lineHeightPx: number;
  /** Horizontal scale ratio (always <= 1, never stretched > 1!) */
  maxWidthPx: number;
  totalHeightPx: number;
}

export const WATER_TOWER_PALETTES: readonly WaterTowerPalette[] = [
  {
    // Hero reference style: faded cream/yellow tank with heavy orange-brown rust, white-gray riveted bowl, dark oxidized roof
    id: 'cream_rust_classic',
    tankBase: '#d8c394',
    tankBand: '#3d3932',
    rustPrimary: '#b86a35',
    rustDark: '#6b3820',
    bowlColor: '#cfd2ce',
    roofColor: '#5c3c2e',
    steelColor: '#5a3a29',
    textColors: ['#1f1c18', '#5e1d16', '#f2e8cf'],
    baseMetalness: 0.34,
    paintRoughness: 0.68,
    rustRoughness: 0.94,
  },
  {
    id: 'sky_blue_weathered',
    tankBase: '#8aaec0',
    tankBand: '#2d4554',
    rustPrimary: '#9d592e',
    rustDark: '#55301a',
    bowlColor: '#c3ccd1',
    roofColor: '#485057',
    steelColor: '#444b52',
    textColors: ['#f3f0e6', '#1b2833', '#d9a441'],
    baseMetalness: 0.38,
    paintRoughness: 0.62,
    rustRoughness: 0.92,
  },
  {
    id: 'galvanized_silver',
    tankBase: '#b8bcc0',
    tankBand: '#3d454c',
    rustPrimary: '#8c5330',
    rustDark: '#4f3222',
    bowlColor: '#a6acb1',
    roofColor: '#5c6368',
    steelColor: '#4c5156',
    textColors: ['#1d2126', '#7a1f1b', '#e8c15d'],
    baseMetalness: 0.68,
    paintRoughness: 0.44,
    rustRoughness: 0.91,
  },
  {
    id: 'oxidized_teal',
    tankBase: '#6f9690',
    tankBand: '#293e3c',
    rustPrimary: '#a65f30',
    rustDark: '#5c331c',
    bowlColor: '#bec8c4',
    roofColor: '#465452',
    steelColor: '#404a48',
    textColors: ['#f4eedc', '#182422', '#e0b050'],
    baseMetalness: 0.36,
    paintRoughness: 0.65,
    rustRoughness: 0.93,
  },
  {
    id: 'frontier_cream_red',
    tankBase: '#dfd5be',
    tankBand: '#7a2b23',
    rustPrimary: '#9e542a',
    rustDark: '#592e1a',
    bowlColor: '#d0d0c9',
    roofColor: '#692a22',
    steelColor: '#553a2c',
    textColors: ['#6c1e18', '#1f1c18', '#243a54'],
    baseMetalness: 0.32,
    paintRoughness: 0.7,
    rustRoughness: 0.94,
  },
  {
    id: 'industrial_slate',
    tankBase: '#788088',
    tankBand: '#2b3036',
    rustPrimary: '#a8602c',
    rustDark: '#5c3217',
    bowlColor: '#989fa6',
    roofColor: '#3f454b',
    steelColor: '#3d4147',
    textColors: ['#f2e6c8', '#e5a93b', '#ffffff'],
    baseMetalness: 0.56,
    paintRoughness: 0.52,
    rustRoughness: 0.93,
  },
];

export const WATER_TOWER_FONTS: readonly WaterTowerFontStyle[] = [
  { id: 'pixel_block', family: 'monospace', weight: 'bold', letterSpacingRatio: 0.08, outlineWidth: 2 },
  { id: 'stencil_heavy', family: 'monospace', weight: '900', letterSpacingRatio: 0.12, outlineWidth: 1 },
  { id: 'municipal_mono', family: '"Courier New", monospace', weight: 'bold', letterSpacingRatio: 0.06, outlineWidth: 2 },
  { id: 'retro_slab', family: 'ui-monospace, Menlo, monospace', weight: '700', letterSpacingRatio: 0.1, outlineWidth: 2 },
];

/** Exact architectural geometry constants shared by renderer, voxel ladder builder, and colliders */
export const WATER_TOWER_DIMS = {
  /** Height from ground pad to catwalk grating deck (meters) */
  catwalkHeightM: 12.0,
  /** Height of cylindrical tank wall above catwalk (meters) */
  tankHeightM: 5.2,
  /** Tank outer radius (meters) */
  tankRadiusM: 3.3,
  /** Catwalk outer radius (meters) */
  catwalkRadiusM: 3.95,
  /** Conical roof peak height above tank top (meters) */
  roofHeightM: 2.35,
  /** Bottom bowl depth hanging below catwalk deck (meters) */
  bowlDepthM: 2.3,
  /** Central riser pipe radius (meters) */
  riserRadiusM: 0.58,
  /** Leg base spread radius from tower center (meters) */
  legBaseSpreadM: 4.15,
  /** Access ladder horizontal offset from tower center on +Z side (meters) */
  ladderOffsetZM: 3.65,
} as const;

function towerHash(seed: number, salt: number): number {
  let n = Math.imul(seed | 0, 374761393) + Math.imul(salt | 0, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function pickWaterTowerStyle(townName: string, seed: number): WaterTowerStyle {
  let nameHash = 0;
  for (let i = 0; i < townName.length; i++) {
    nameHash = (Math.imul(nameHash, 31) + townName.charCodeAt(i)) | 0;
  }
  const combined = (seed | 0) ^ nameHash;
  const palIdx = Math.floor(towerHash(combined, 11) * WATER_TOWER_PALETTES.length) % WATER_TOWER_PALETTES.length;
  const palette = WATER_TOWER_PALETTES[palIdx];
  const fontIdx = Math.floor(towerHash(combined, 23) * WATER_TOWER_FONTS.length) % WATER_TOWER_FONTS.length;
  const font = WATER_TOWER_FONTS[fontIdx];
  const textColor = palette.textColors[Math.floor(towerHash(combined, 37) * palette.textColors.length) % palette.textColors.length];
  const outlineColor =
    textColor === '#f3f0e6' || textColor === '#f4eedc' || textColor === '#f2e8cf' || textColor === '#f2e6c8' || textColor === '#ffffff' || textColor === '#e8c15d' || textColor === '#e5a93b' || textColor === '#e0b050' || textColor === '#d9a441'
      ? 'rgba(20,16,14,0.82)'
      : 'rgba(240,234,218,0.42)';
  const subtitles = ['WYO.', 'EST. 1954', 'WATER CO.', 'MUNICIPAL', 'DIST. #4', ''];
  const subtitle = subtitles[Math.floor(towerHash(combined, 53) * subtitles.length) % subtitles.length];
  const rustIntensity = 0.28 + towerHash(combined, 71) * 0.54;
  return {
    palette,
    font,
    textColor,
    outlineColor,
    rustIntensity,
    texSeed: Math.abs(combined) || 1337,
    uppercase: towerHash(combined, 89) > 0.15,
    subtitle,
  };
}

/**
 * Splits & scales any town name to fit cleanly inside a curved water-tower panel
 * with zero clipping, wrapping long multi-word names onto 2 lines when clearer.
 */
export function computeWaterTowerTextLayout(
  rawName: string,
  panelWidthPx: number,
  panelHeightPx: number,
  letterSpacingRatio = 0.08,
): WaterTowerTextLayout {
  const cleaned = rawName.trim().replace(/\s+/g, ' ') || 'TOWN';
  const maxWidthPx = Math.max(16, Math.floor(panelWidthPx * 0.86));
  const maxHeightPx = Math.max(12, Math.floor(panelHeightPx * 0.72));

  // Choose single-line vs 2-line split for readability on long names
  const words = cleaned.split(' ');
  const singleLine = [cleaned];
  let bestLines = singleLine;
  if (cleaned.length > 13 && words.length >= 2) {
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const diff = Math.abs(a.length - b.length);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestLines = [a, b];
      }
    }
  }

  // Average monospace glyph advance ratio ~0.64em + letter spacing
  const charAdvance = 0.64 + letterSpacingRatio;
  const evalFontSize = (lines: string[]): number => {
    const longest = Math.max(1, ...lines.map((l) => l.length));
    const widthLimit = maxWidthPx / (longest * charAdvance);
    const heightLimit = maxHeightPx / (lines.length * 1.18);
    return Math.max(6, Math.floor(Math.min(widthLimit, heightLimit, panelHeightPx * 0.48)));
  };

  const fsSingle = evalFontSize(singleLine);
  const fsSplit = evalFontSize(bestLines);
  const lines = bestLines.length > 1 && fsSplit > fsSingle * 1.16 ? bestLines : singleLine;
  const fontSizePx = Math.max(6, lines === singleLine ? fsSingle : fsSplit);
  const lineHeightPx = Math.round(fontSizePx * 1.18);
  const totalHeightPx = lineHeightPx * lines.length;
  return {
    lines,
    fontSizePx,
    lineHeightPx,
    maxWidthPx,
    totalHeightPx,
  };
}

export interface WaterTowerLadderZone {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Returns the exact climbable volume matching the steel ladder built directly into
 * the voxel water tower 3D model (+Z side), extending slightly above the catwalk deck
 * so players step smoothly over the rim through the open hatch.
 */
export function getWaterTowerLadderZone(wx: number, wy: number, wz: number, yaw = 0): WaterTowerLadderZone {
  const { catwalkHeightM, ladderOffsetZM } = WATER_TOWER_DIMS;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  // Rotate local ladder center (0, ladderOffsetZM) by yaw around (wx, wz)
  const lcx = wx + sinY * ladderOffsetZM;
  const lcz = wz + cosY * ladderOffsetZM;
  const halfW = 0.56;
  const halfD = 0.58;
  const extX = Math.abs(cosY) * halfW + Math.abs(sinY) * halfD;
  const extZ = Math.abs(sinY) * halfW + Math.abs(cosY) * halfD;
  return {
    minX: lcx - extX,
    maxX: lcx + extX,
    minY: wy,
    maxY: wy + catwalkHeightM + 1.15,
    minZ: lcz - extZ,
    maxZ: lcz + extZ,
  };
}

export function isOnWaterTowerLadder(zone: WaterTowerLadderZone, x: number, y: number, z: number): boolean {
  return (
    x >= zone.minX &&
    x <= zone.maxX &&
    z >= zone.minZ &&
    z <= zone.maxZ &&
    y + 1.48 >= zone.minY &&
    y - 0.08 <= zone.maxY
  );
}

/**
 * Generates high-precision solid collision boxes tightly matching every voxel sub-part
 * of the pixelated water tower model:
 * - 4 concrete pier footings
 * - 4 segmented angled steel legs (8 stacked segments each) + horizontal girts
 * - Central flanged riser pipe
 * - Stepped underside bowl rings
 * - Octagonal stepped tank wall (3 overlapping boxes approximating exact footprint)
 * - Walkable catwalk deck ring leaving the +Z ladder hatch completely open
 * - Waist-high outer safety handrail rim leaving the hatch gap open
 * - Stepped voxel roof tiers
 */
export function getWaterTowerColliderBoxes(wx: number, wy: number, wz: number, yaw = 0): SolidColliderBox[] {
  const {
    catwalkHeightM,
    tankHeightM,
    tankRadiusM,
    catwalkRadiusM,
    bowlDepthM,
    roofHeightM,
    riserRadiusM,
    legBaseSpreadM,
    ladderOffsetZM,
  } = WATER_TOWER_DIMS;
  const boxes: SolidColliderBox[] = [];
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const pushLocalBox = (minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number) => {
    if (Math.abs(yaw) < 1e-4) {
      boxes.push({ minX: wx + minX, maxX: wx + maxX, minY, maxY, minZ: wz + minZ, maxZ: wz + maxZ });
      return;
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const hx = (maxX - minX) * 0.5;
    const hz = (maxZ - minZ) * 0.5;
    const rcx = wx + cx * cosY + cz * sinY;
    const rcz = wz - cx * sinY + cz * cosY;
    const rhx = Math.abs(cosY) * hx + Math.abs(sinY) * hz;
    const rhz = Math.abs(sinY) * hx + Math.abs(cosY) * hz;
    boxes.push({ minX: rcx - rhx, maxX: rcx + rhx, minY, maxY, minZ: rcz - rhz, maxZ: rcz + rhz });
  };

  // 1. Central riser pipe (tight shaft from ground pad to bottom of bowl)
  const riserTop = wy + catwalkHeightM - bowlDepthM * 0.4;
  boxes.push({
    minX: wx - riserRadiusM,
    maxX: wx + riserRadiusM,
    minY: wy,
    maxY: riserTop,
    minZ: wz - riserRadiusM,
    maxZ: wz + riserRadiusM,
  });

  // 2. Stepped voxel underside bowl (4 tight concentric tiers matching renderer!)
  const bowlSteps = 4;
  const stepH = bowlDepthM / bowlSteps;
  for (let i = 0; i < bowlSteps; i++) {
    const t = (i + 1) / bowlSteps;
    const r = riserRadiusM + (tankRadiusM * 0.94 - riserRadiusM) * Math.sin(t * Math.PI * 0.5);
    const y0 = wy + catwalkHeightM - bowlDepthM + i * stepH;
    const y1 = y0 + stepH;
    boxes.push({
      minX: wx - r * 0.88,
      maxX: wx + r * 0.88,
      minY: y0,
      maxY: y1,
      minZ: wz - r * 0.88,
      maxZ: wz + r * 0.88,
    });
  }

  // 3. Octagonal voxel tank body (cross pair + central square closely matching voxel ring)
  const tankBot = wy + catwalkHeightM;
  const tankTop = tankBot + tankHeightM;
  const tankFlat = tankRadiusM * 0.96;
  const tankNarrow = tankRadiusM * 0.46;
  const tankMid = tankRadiusM * 0.78;
  boxes.push(
    {
      minX: wx - tankFlat,
      maxX: wx + tankFlat,
      minY: tankBot,
      maxY: tankTop,
      minZ: wz - tankNarrow,
      maxZ: wz + tankNarrow,
    },
    {
      minX: wx - tankNarrow,
      maxX: wx + tankNarrow,
      minY: tankBot,
      maxY: tankTop,
      minZ: wz - tankFlat,
      maxZ: wz + tankFlat,
    },
    {
      minX: wx - tankMid,
      maxX: wx + tankMid,
      minY: tankBot,
      maxY: tankTop,
      minZ: wz - tankMid,
      maxZ: wz + tankMid,
    },
  );

  // 4. Stepped voxel roof tiers (allows standing if landed on roof!)
  const roofSteps = 3;
  const rStepH = roofHeightM / roofSteps;
  for (let i = 0; i < roofSteps; i++) {
    const r = (tankRadiusM + 0.35) * (1 - (i + 0.5) / (roofSteps + 0.2));
    boxes.push({
      minX: wx - r * 0.88,
      maxX: wx + r * 0.88,
      minY: tankTop + i * rStepH,
      maxY: tankTop + (i + 1) * rStepH,
      minZ: wz - r * 0.88,
      maxZ: wz + r * 0.88,
    });
  }

  // 5. Walkable catwalk ring (leaves exact climb-through hatch notch open on +Z side!)
  const deckBot = wy + catwalkHeightM - 0.30;
  const deckTop = wy + catwalkHeightM;
  const hatchHalfW = 0.48;
  // North deck slab
  boxes.push({
    minX: wx - catwalkRadiusM,
    maxX: wx + catwalkRadiusM,
    minY: deckBot,
    maxY: deckTop,
    minZ: wz - catwalkRadiusM,
    maxZ: wz - tankRadiusM + 0.25,
  });
  // West deck slab
  boxes.push({
    minX: wx - catwalkRadiusM,
    maxX: wx - tankRadiusM + 0.25,
    minY: deckBot,
    maxY: deckTop,
    minZ: wz - tankRadiusM + 0.25,
    maxZ: wz + catwalkRadiusM,
  });
  // East deck slab
  boxes.push({
    minX: wx + tankRadiusM - 0.25,
    maxX: wx + catwalkRadiusM,
    minY: deckBot,
    maxY: deckTop,
    minZ: wz - tankRadiusM + 0.25,
    maxZ: wz + catwalkRadiusM,
  });
  // South deck slabs flanking the open ladder hatch
  boxes.push({
    minX: wx - tankRadiusM + 0.25,
    maxX: wx - hatchHalfW,
    minY: deckBot,
    maxY: deckTop,
    minZ: wz + tankRadiusM - 0.25,
    maxZ: wz + catwalkRadiusM,
  });
  boxes.push({
    minX: wx + hatchHalfW,
    maxX: wx + tankRadiusM - 0.25,
    minY: deckBot,
    maxY: deckTop,
    minZ: wz + tankRadiusM - 0.25,
    maxZ: wz + catwalkRadiusM,
  });
  // Tight landing edge immediately inside the ladder hatch
  if (ladderOffsetZM - 0.56 > tankRadiusM - 0.25) {
    boxes.push({
      minX: wx - hatchHalfW,
      maxX: wx + hatchHalfW,
      minY: deckBot,
      maxY: deckTop,
      minZ: wz + tankRadiusM - 0.25,
      maxZ: wz + ladderOffsetZM - 0.56,
    });
  }

  // 6. Outer catwalk safety handrail colliders (waist high, leaving hatch gap open)
  const railH = 1.02;
  const railT = 0.08;
  // North rail
  boxes.push({
    minX: wx - catwalkRadiusM,
    maxX: wx + catwalkRadiusM,
    minY: deckTop,
    maxY: deckTop + railH,
    minZ: wz - catwalkRadiusM,
    maxZ: wz - catwalkRadiusM + railT,
  });
  // West rail
  boxes.push({
    minX: wx - catwalkRadiusM,
    maxX: wx - catwalkRadiusM + railT,
    minY: deckTop,
    maxY: deckTop + railH,
    minZ: wz - catwalkRadiusM,
    maxZ: wz + catwalkRadiusM,
  });
  // East rail
  boxes.push({
    minX: wx + catwalkRadiusM - railT,
    maxX: wx + catwalkRadiusM,
    minY: deckTop,
    maxY: deckTop + railH,
    minZ: wz - catwalkRadiusM,
    maxZ: wz + catwalkRadiusM,
  });
  // South rail split around ladder hatch
  boxes.push({
    minX: wx - catwalkRadiusM,
    maxX: wx - hatchHalfW - 0.06,
    minY: deckTop,
    maxY: deckTop + railH,
    minZ: wz + catwalkRadiusM - railT,
    maxZ: wz + catwalkRadiusM,
  });
  boxes.push({
    minX: wx + hatchHalfW + 0.06,
    maxX: wx + catwalkRadiusM,
    minY: deckTop,
    maxY: deckTop + railH,
    minZ: wz + catwalkRadiusM - railT,
    maxZ: wz + catwalkRadiusM,
  });

  // 7. Four concrete pier footings + tightly segmented angled steel legs (8 segments per leg!)
  const corners: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  const baseSpread = legBaseSpreadM * Math.SQRT1_2;
  const topSpread = (tankRadiusM + 0.12) * Math.SQRT1_2;
  const legSegs = 8;
  const legH = catwalkHeightM - 0.30;
  const legSegH = legH / legSegs;
  const legHalf = 0.19;

  for (const [sx, sz] of corners) {
    // Concrete footing pier at ground level
    const fpx = wx + sx * baseSpread;
    const fpz = wz + sz * baseSpread;
    boxes.push({
      minX: fpx - VOXEL_SIZE * 0.72,
      maxX: fpx + VOXEL_SIZE * 0.72,
      minY: wy,
      maxY: wy + 0.95,
      minZ: fpz - VOXEL_SIZE * 0.72,
      maxZ: fpz + VOXEL_SIZE * 0.72,
    });
    // Segmented angled steel beam column rising precisely along the leg path
    for (let s = 0; s < legSegs; s++) {
      const tMid = (s + 0.5) / legSegs;
      const curSpread = baseSpread + (topSpread - baseSpread) * tMid;
      const lx = wx + sx * curSpread;
      const lz = wz + sz * curSpread;
      const y0 = wy + s * legSegH;
      boxes.push({
        minX: lx - legHalf,
        maxX: lx + legHalf,
        minY: y0,
        maxY: y0 + legSegH,
        minZ: lz - legHalf,
        maxZ: lz + legHalf,
      });
    }
  }

  // 8. Horizontal leg girt beams at mid tiers (matching voxel cross-members)
  for (const t of [0.34, 0.67]) {
    const gy = wy + legH * t;
    const sp = baseSpread + (topSpread - baseSpread) * t;
    const gh = 0.12;
    boxes.push(
      { minX: wx - sp, maxX: wx + sp, minY: gy - gh, maxY: gy + gh, minZ: wz - sp - gh, maxZ: wz - sp + gh },
      { minX: wx - sp, maxX: wx + sp, minY: gy - gh, maxY: gy + gh, minZ: wz + sp - gh, maxZ: wz + sp + gh },
      { minX: wx - sp - gh, maxX: wx - sp + gh, minY: gy - gh, maxY: gy + gh, minZ: wz - sp, maxZ: wz + sp },
      { minX: wx + sp - gh, maxX: wx + sp + gh, minY: gy - gh, maxY: gy + gh, minZ: wz - sp, maxZ: wz + sp },
    );
  }

  // 9. Solid ladder backing & side rail collision boxes (stops players walking/falling straight through the ladder!)
  // Leaves the top hatch above deckBot completely open so pressing W steps smoothly onto the catwalk deck.
  const ladderSolidTopY = wy + catwalkHeightM - 0.30;
  pushLocalBox(-0.34, 0.34, wy, ladderSolidTopY, ladderOffsetZM - 0.16, ladderOffsetZM - 0.04);
  pushLocalBox(-0.38, -0.26, wy, wy + catwalkHeightM + 0.95, ladderOffsetZM - 0.10, ladderOffsetZM + 0.10);
  pushLocalBox(0.26, 0.38, wy, wy + catwalkHeightM + 0.95, ladderOffsetZM - 0.10, ladderOffsetZM + 0.10);

  return boxes;
}

