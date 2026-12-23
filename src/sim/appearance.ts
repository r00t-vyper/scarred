/**
 * Shared Character Appearance System (Pure TypeScript, zero Three.js dependency).
 *
 * Single source of truth for:
 * - 20 high-detail 16x16 face presets (10 male, 10 female) with matched skin tones
 * - Natural hair color palette (8 realistic shades)
 * - Hair style presets (shown when player or NPC is not wearing a hat/helmet)
 * - 2D Canvas pixel-art portrait renderer shared by UI previews & 3D rigs
 */

export type GenderKind = 'male' | 'female';

export type HairStyleId =
  | 'short_crop'
  | 'frontier_part'
  | 'slicked_back'
  | 'shaggy'
  | 'buzz'
  | 'ponytail'
  | 'bob_cut'
  | 'braid_back'
  | 'wild_long'
  | 'bald';

export interface HairColorOption {
  id: string;
  label: string;
  hex: number;
  css: string;
}

export interface HairStyleOption {
  id: HairStyleId;
  label: string;
  genderHint: 'unisex' | GenderKind;
}

export interface FacePreset {
  id: string;
  name: string;
  gender: GenderKind;
  skinHex: number;
  skinShadowHex: number;
  skinHighlightHex: number;
  eyeHex: number;
  lipHex: number;
  blushHex?: number;
  hasBeard?: boolean;
  hasStubble?: boolean;
  hasGoatee?: boolean;
  hasScar?: boolean;
  scarVariant?: 'cheek' | 'brow' | 'bridge' | 'lip' | 'jaw';
  hasFreckles?: boolean;
  hasLashes?: boolean;
  thickBrows?: boolean;
  cheekMark?: 'none' | 'smudge' | 'bandage' | 'crease';
  defaultHairStyle: HairStyleId;
  defaultHairColorId: string;
  seedOffset: number;
}

export interface CharacterAppearance {
  facePresetId: string;
  hairStyleId: HairStyleId;
  hairColorHex: number;
}

export const NATURAL_HAIR_COLORS: HairColorOption[] = [
  { id: 'black', label: 'Jet Black', hex: 0x1d1816, css: '#1d1816' },
  { id: 'espresso', label: 'Espresso', hex: 0x332319, css: '#332319' },
  { id: 'chestnut', label: 'Chestnut', hex: 0x543624, css: '#543624' },
  { id: 'auburn', label: 'Auburn', hex: 0x753a24, css: '#753a24' },
  { id: 'dirty_blonde', label: 'Dirty Blonde', hex: 0x8c704d, css: '#8c704d' },
  { id: 'honey_blonde', label: 'Honey Blonde', hex: 0xb8965d, css: '#b8965d' },
  { id: 'ash_gray', label: 'Ash Gray', hex: 0x78736d, css: '#78736d' },
  { id: 'silver', label: 'Silver', hex: 0xb5afa8, css: '#b5afa8' },
];

export const HAIR_STYLE_OPTIONS: HairStyleOption[] = [
  { id: 'short_crop', label: 'Short Crop', genderHint: 'unisex' },
  { id: 'frontier_part', label: 'Side Part', genderHint: 'unisex' },
  { id: 'slicked_back', label: 'Slicked', genderHint: 'male' },
  { id: 'shaggy', label: 'Shaggy', genderHint: 'unisex' },
  { id: 'buzz', label: 'Buzz', genderHint: 'male' },
  { id: 'ponytail', label: 'Ponytail', genderHint: 'female' },
  { id: 'bob_cut', label: 'Bob Cut', genderHint: 'female' },
  { id: 'braid_back', label: 'Braid', genderHint: 'female' },
  { id: 'wild_long', label: 'Long Loose', genderHint: 'female' },
  { id: 'bald', label: 'Shaved', genderHint: 'unisex' },
];

export const FACE_PRESETS: FacePreset[] = [
  // 10 Male Presets
  {
    id: 'm_drifter',
    name: 'Caleb',
    gender: 'male',
    skinHex: 0xdcb18c,
    skinShadowHex: 0xb68964,
    skinHighlightHex: 0xeac5a2,
    eyeHex: 0x45583c,
    lipHex: 0x9b6456,
    hasStubble: true,
    thickBrows: true,
    cheekMark: 'crease',
    defaultHairStyle: 'short_crop',
    defaultHairColorId: 'espresso',
    seedOffset: 101,
  },
  {
    id: 'm_ranger',
    name: 'Hank',
    gender: 'male',
    skinHex: 0xe5c2a3,
    skinShadowHex: 0xbd9574,
    skinHighlightHex: 0xf2d5ba,
    eyeHex: 0x3b5870,
    lipHex: 0x9a6558,
    hasBeard: true,
    hasScar: true,
    thickBrows: true,
    defaultHairStyle: 'frontier_part',
    defaultHairColorId: 'chestnut',
    seedOffset: 202,
  },
  {
    id: 'm_scout',
    name: 'Mateo',
    gender: 'male',
    skinHex: 0xc69068,
    skinShadowHex: 0x996946,
    skinHighlightHex: 0xdca77f,
    eyeHex: 0x3a261a,
    lipHex: 0x824c40,
    hasGoatee: true,
    thickBrows: true,
    defaultHairStyle: 'slicked_back',
    defaultHairColorId: 'black',
    seedOffset: 303,
  },
  {
    id: 'm_homesteader',
    name: 'Marcus',
    gender: 'male',
    skinHex: 0x7d5238,
    skinShadowHex: 0x593722,
    skinHighlightHex: 0x99684a,
    eyeHex: 0x2a1c14,
    lipHex: 0x623b2c,
    hasBeard: true,
    thickBrows: true,
    cheekMark: 'crease',
    defaultHairStyle: 'buzz',
    defaultHairColorId: 'black',
    seedOffset: 404,
  },
  {
    id: 'm_medic',
    name: 'Kenji',
    gender: 'male',
    skinHex: 0xe0be99,
    skinShadowHex: 0xb7936e,
    skinHighlightHex: 0xefd3b2,
    eyeHex: 0x2c221d,
    lipHex: 0xa16a5e,
    cheekMark: 'none',
    defaultHairStyle: 'shaggy',
    defaultHairColorId: 'black',
    seedOffset: 505,
  },
  // 5 Additional Scarred Male Presets (player-only scars)
  {
    id: 'm_bounty',
    name: 'Wyatt',
    gender: 'male',
    skinHex: 0xdfb793,
    skinShadowHex: 0xb68d68,
    skinHighlightHex: 0xedd0b2,
    eyeHex: 0x4b5f6c,
    lipHex: 0x946051,
    hasStubble: true,
    hasScar: true,
    scarVariant: 'brow',
    thickBrows: true,
    cheekMark: 'crease',
    defaultHairStyle: 'slicked_back',
    defaultHairColorId: 'espresso',
    seedOffset: 1111,
  },
  {
    id: 'm_blacksmith',
    name: 'Dante',
    gender: 'male',
    skinHex: 0x9a6b48,
    skinShadowHex: 0x734b2e,
    skinHighlightHex: 0xb4825d,
    eyeHex: 0x352418,
    lipHex: 0x744738,
    hasBeard: true,
    hasScar: true,
    scarVariant: 'bridge',
    thickBrows: true,
    cheekMark: 'smudge',
    defaultHairStyle: 'buzz',
    defaultHairColorId: 'black',
    seedOffset: 1212,
  },
  {
    id: 'm_stalker',
    name: 'Viktor',
    gender: 'male',
    skinHex: 0xe6cbb2,
    skinShadowHex: 0xbfa084,
    skinHighlightHex: 0xf4dec9,
    eyeHex: 0x566470,
    lipHex: 0xa16c61,
    hasGoatee: true,
    hasScar: true,
    scarVariant: 'jaw',
    thickBrows: true,
    defaultHairStyle: 'short_crop',
    defaultHairColorId: 'ash_gray',
    seedOffset: 1313,
  },
  {
    id: 'm_trapper',
    name: 'Boone',
    gender: 'male',
    skinHex: 0xc9966e,
    skinShadowHex: 0x9e6f4a,
    skinHighlightHex: 0xdfad86,
    eyeHex: 0x4b5c3e,
    lipHex: 0x895346,
    hasBeard: true,
    hasScar: true,
    scarVariant: 'cheek',
    thickBrows: true,
    cheekMark: 'crease',
    defaultHairStyle: 'shaggy',
    defaultHairColorId: 'auburn',
    seedOffset: 1414,
  },
  {
    id: 'm_outlaw',
    name: 'Ramon',
    gender: 'male',
    skinHex: 0xb58059,
    skinShadowHex: 0x8c5c39,
    skinHighlightHex: 0xcc9770,
    eyeHex: 0x2d1e15,
    lipHex: 0x7c4a3c,
    hasStubble: true,
    hasScar: true,
    scarVariant: 'lip',
    thickBrows: true,
    defaultHairStyle: 'frontier_part',
    defaultHairColorId: 'black',
    seedOffset: 1515,
  },

  // 10 Female Presets
  {
    id: 'f_wrangler',
    name: 'Tess',
    gender: 'female',
    skinHex: 0xe8c6aa,
    skinShadowHex: 0xc29a7c,
    skinHighlightHex: 0xf6dbc2,
    eyeHex: 0x3f6448,
    lipHex: 0xb46763,
    blushHex: 0xdc9a8b,
    hasFreckles: true,
    hasLashes: true,
    defaultHairStyle: 'ponytail',
    defaultHairColorId: 'auburn',
    seedOffset: 606,
  },
  {
    id: 'f_trapper',
    name: 'Maya',
    gender: 'female',
    skinHex: 0xd19f76,
    skinShadowHex: 0xa87852,
    skinHighlightHex: 0xe4b68f,
    eyeHex: 0x4c331e,
    lipHex: 0xa25a52,
    blushHex: 0xc5816b,
    hasLashes: true,
    cheekMark: 'none',
    defaultHairStyle: 'braid_back',
    defaultHairColorId: 'chestnut',
    seedOffset: 707,
  },
  {
    id: 'f_mechanic',
    name: 'Elena',
    gender: 'female',
    skinHex: 0xc48e66,
    skinShadowHex: 0x986845,
    skinHighlightHex: 0xd8a57e,
    eyeHex: 0x484b31,
    lipHex: 0x99534c,
    blushHex: 0xb7755f,
    hasLashes: true,
    hasScar: true,
    cheekMark: 'smudge',
    defaultHairStyle: 'bob_cut',
    defaultHairColorId: 'espresso',
    seedOffset: 808,
  },
  {
    id: 'f_warden',
    name: 'Amara',
    gender: 'female',
    skinHex: 0x6e4730,
    skinShadowHex: 0x4e2f1d,
    skinHighlightHex: 0x895d43,
    eyeHex: 0x261a12,
    lipHex: 0x6c3d35,
    blushHex: 0x804b39,
    hasLashes: true,
    defaultHairStyle: 'wild_long',
    defaultHairColorId: 'black',
    seedOffset: 909,
  },
  {
    id: 'f_nomad',
    name: 'Hana',
    gender: 'female',
    skinHex: 0xecd0b8,
    skinShadowHex: 0xc6a489,
    skinHighlightHex: 0xf8e2cf,
    eyeHex: 0x425a6e,
    lipHex: 0xbc706c,
    blushHex: 0xe2a298,
    hasFreckles: true,
    hasLashes: true,
    defaultHairStyle: 'shaggy',
    defaultHairColorId: 'honey_blonde',
    seedOffset: 1010,
  },
  // 5 Additional Scarred Female Presets (player-only scars)
  {
    id: 'f_sheriff',
    name: 'Cora',
    gender: 'female',
    skinHex: 0xe3bfa0,
    skinShadowHex: 0xbb9474,
    skinHighlightHex: 0xf1d4ba,
    eyeHex: 0x3b5b6d,
    lipHex: 0xa8605b,
    blushHex: 0xd38e80,
    hasLashes: true,
    hasScar: true,
    scarVariant: 'brow',
    cheekMark: 'none',
    defaultHairStyle: 'ponytail',
    defaultHairColorId: 'chestnut',
    seedOffset: 1616,
  },
  {
    id: 'f_hunter',
    name: 'Sora',
    gender: 'female',
    skinHex: 0xdab490,
    skinShadowHex: 0xb28a66,
    skinHighlightHex: 0xeccaa7,
    eyeHex: 0x2f251e,
    lipHex: 0x9f5d56,
    blushHex: 0xc98a78,
    hasLashes: true,
    hasScar: true,
    scarVariant: 'bridge',
    defaultHairStyle: 'bob_cut',
    defaultHairColorId: 'black',
    seedOffset: 1717,
  },
  {
    id: 'f_drifter',
    name: 'Nadia',
    gender: 'female',
    skinHex: 0x8a5b3e,
    skinShadowHex: 0x643e27,
    skinHighlightHex: 0xa37151,
    eyeHex: 0x312015,
    lipHex: 0x76443b,
    blushHex: 0x925946,
    hasLashes: true,
    hasScar: true,
    scarVariant: 'jaw',
    cheekMark: 'crease',
    defaultHairStyle: 'braid_back',
    defaultHairColorId: 'espresso',
    seedOffset: 1818,
  },
  {
    id: 'f_medic',
    name: 'Freya',
    gender: 'female',
    skinHex: 0xe9cbb1,
    skinShadowHex: 0xc3a286,
    skinHighlightHex: 0xf6dfca,
    eyeHex: 0x456852,
    lipHex: 0xb66965,
    blushHex: 0xd99b8e,
    hasFreckles: true,
    hasLashes: true,
    hasScar: true,
    scarVariant: 'cheek',
    defaultHairStyle: 'wild_long',
    defaultHairColorId: 'auburn',
    seedOffset: 1919,
  },
  {
    id: 'f_raider',
    name: 'Vesper',
    gender: 'female',
    skinHex: 0xbe8862,
    skinShadowHex: 0x946240,
    skinHighlightHex: 0xd39f79,
    eyeHex: 0x46513a,
    lipHex: 0x95524b,
    blushHex: 0xb3715d,
    hasLashes: true,
    hasScar: true,
    scarVariant: 'lip',
    cheekMark: 'smudge',
    defaultHairStyle: 'shaggy',
    defaultHairColorId: 'silver',
    seedOffset: 2020,
  },
];

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  facePresetId: FACE_PRESETS[0].id,
  hairStyleId: FACE_PRESETS[0].defaultHairStyle,
  hairColorHex:
    NATURAL_HAIR_COLORS.find((c) => c.id === FACE_PRESETS[0].defaultHairColorId)?.hex ?? 0x332319,
};

export function getFacePreset(facePresetId?: string | null): FacePreset {
  if (facePresetId) {
    const found = FACE_PRESETS.find((p) => p.id === facePresetId);
    if (found) return found;
  }
  return FACE_PRESETS[0];
}

export function getHairColorHexById(colorId?: string | null): number {
  const found = NATURAL_HAIR_COLORS.find((c) => c.id === colorId);
  return found ? found.hex : NATURAL_HAIR_COLORS[1].hex;
}

export function sanitizeAppearance(
  raw?: Partial<CharacterAppearance> | null,
): CharacterAppearance {
  const preset = getFacePreset(raw?.facePresetId);
  const validStyle = HAIR_STYLE_OPTIONS.some((s) => s.id === raw?.hairStyleId)
    ? (raw!.hairStyleId as HairStyleId)
    : preset.defaultHairStyle;
  const hairHex =
    typeof raw?.hairColorHex === 'number' && Number.isFinite(raw.hairColorHex)
      ? raw.hairColorHex & 0xffffff
      : getHairColorHexById(preset.defaultHairColorId);
  return {
    facePresetId: preset.id,
    hairStyleId: validStyle,
    hairColorHex: hairHex,
  };
}

export function pickNpcAppearanceFromSeed(
  seed: number,
  isFemale: boolean,
): { preset: FacePreset; hairStyleId: HairStyleId; hairColorHex: number } {
  const pool = FACE_PRESETS.filter((p) => p.gender === (isFemale ? 'female' : 'male'));
  const s = Math.abs(Math.floor(seed));
  const preset = pool[s % pool.length] ?? FACE_PRESETS[0];
  const stylePool = HAIR_STYLE_OPTIONS.filter(
    (h) => h.id !== 'bald' && (h.genderHint === 'unisex' || h.genderHint === preset.gender),
  );
  const hairStyleId =
    s % 13 === 0 && !isFemale
      ? 'bald'
      : stylePool[(s * 3 + 1) % stylePool.length]?.id ?? preset.defaultHairStyle;
  const hairColorHex = NATURAL_HAIR_COLORS[(s * 7 + 2) % NATURAL_HAIR_COLORS.length].hex;
  return { preset, hairStyleId, hairColorHex };
}

function seededRng(seed: number): () => number {
  let s = (seed ^ 0x85ebca6b) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function hexToRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function rgbStr(r: number, g: number, b: number): string {
  return `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
}

/**
 * Draws a crisp 16x16 pixel-art survivor face onto any 2D CanvasRenderingContext2D.
 * Used identically for 3D Three.js textures AND character-creator preview portraits.
 */
export function drawFacePixelsToCanvas(
  ctx: CanvasRenderingContext2D,
  preset: FacePreset,
  hairHex: number,
  options: {
    hairStyleId?: HairStyleId;
    seed?: number;
    hasBeardOverride?: boolean;
    hasScarOverride?: boolean;
    hasGoggles?: boolean;
    hideHairline?: boolean;
    raiderMask?: 'none' | 'skull' | 'welder' | 'respirator' | 'warpaint';
  } = {},
): void {
  ctx.imageSmoothingEnabled = false;
  const rnd = seededRng((options.seed ?? preset.seedOffset) + preset.seedOffset);

  const [sr, sg, sb] = hexToRgb(preset.skinHex);
  const [shr, shg, shb] = hexToRgb(preset.skinShadowHex);
  const [hlr, hlg, hlb] = hexToRgb(preset.skinHighlightHex);
  const [hr, hg, hb] = hexToRgb(hairHex);
  const [er, eg, eb] = hexToRgb(preset.eyeHex);
  const [lr, lg, lb] = hexToRgb(preset.lipHex);

  const hairStr = rgbStr(hr, hg, hb);
  const hairDarkStr = rgbStr(hr - 24, hg - 24, hb - 24);
  const hairHiStr = rgbStr(hr + 22, hg + 20, hb + 16);

  // Base skin canvas with micro-grain, soft forehead/cheekbone highlights & cohesive jaw/side shading
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = Math.round((rnd() - 0.5) * 7);
      const isJaw = y >= 15 || (y === 14 && (x <= 1 || x >= 14));
      const isSideShade = x === 0 || x === 15;
      const isBrowShadow = y === 4 && x >= 2 && x <= 13;
      const isUnderEye = y === 8 && ((x >= 3 && x <= 5) || (x >= 10 && x <= 12));
      const isForeheadHi = y === 3 && x >= 5 && x <= 10;
      const isCheekHi = y >= 8 && y <= 9 && ((x >= 2 && x <= 3) || (x >= 12 && x <= 13));
      const isNoseHi = y >= 7 && y <= 9 && x === 7;
      let r = sr + n;
      let g = sg + n;
      let b = sb + n;
      if (isJaw) {
        r = r * 0.48 + shr * 0.52;
        g = g * 0.48 + shg * 0.52;
        b = b * 0.48 + shb * 0.52;
      } else if (isSideShade) {
        // Gentle edge blend so front face transitions seamlessly into side-head skin
        r = r * 0.72 + shr * 0.28;
        g = g * 0.72 + shg * 0.28;
        b = b * 0.72 + shb * 0.28;
      } else if (isBrowShadow || isUnderEye) {
        r = r * 0.78 + shr * 0.22;
        g = g * 0.78 + shg * 0.22;
        b = b * 0.78 + shb * 0.22;
      } else if (isCheekHi || isNoseHi || isForeheadHi) {
        r = (r * 0.6 + hlr * 0.4);
        g = (g * 0.6 + hlg * 0.4);
        b = (b * 0.6 + hlb * 0.4);
      }
      ctx.fillStyle = rgbStr(r, g, b);
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Raiders with full masks draw over the face cleanly
  if (options.raiderMask === 'skull') {
    ctx.fillStyle = '#1b1716';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#d6cfc2';
    ctx.fillRect(2, 2, 12, 10);
    ctx.fillRect(4, 11, 8, 5);
    ctx.fillStyle = '#120e0e';
    ctx.fillRect(3, 5, 4, 4);
    ctx.fillRect(9, 5, 4, 4);
    ctx.fillStyle = '#e0422b';
    ctx.fillRect(5, 7, 1, 1);
    ctx.fillRect(10, 7, 1, 1);
    ctx.fillStyle = '#120e0e';
    ctx.fillRect(7, 9, 2, 2);
    for (let tx = 4; tx <= 10; tx += 2) ctx.fillRect(tx, 12, 1, 3);
    return;
  }
  if (options.raiderMask === 'welder') {
    ctx.fillStyle = '#383430';
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = '#5a4636';
    ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = '#9aa0a6';
    ctx.fillRect(2, 2, 1, 1);
    ctx.fillRect(13, 2, 1, 1);
    ctx.fillRect(2, 13, 1, 1);
    ctx.fillRect(13, 13, 1, 1);
    ctx.fillStyle = '#110e0c';
    ctx.fillRect(2, 6, 12, 3);
    ctx.fillStyle = '#ff6b2b';
    ctx.fillRect(3, 7, 4, 1);
    ctx.fillRect(9, 7, 4, 1);
    ctx.fillStyle = '#1b1714';
    ctx.fillRect(5, 11, 6, 1);
    ctx.fillRect(5, 13, 6, 1);
    return;
  }
  if (options.raiderMask === 'respirator') {
    ctx.fillStyle = '#242120';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#8b2f24';
    ctx.fillRect(3, 5, 4, 3);
    ctx.fillRect(9, 5, 4, 3);
    ctx.fillStyle = '#f2d2b0';
    ctx.fillRect(4, 6, 2, 1);
    ctx.fillRect(10, 6, 2, 1);
    ctx.fillStyle = '#4e4842';
    ctx.fillRect(4, 10, 8, 5);
    ctx.fillStyle = '#1b1918';
    ctx.fillRect(1, 11, 4, 4);
    ctx.fillRect(11, 11, 4, 4);
    ctx.fillStyle = '#a07842';
    ctx.fillRect(6, 11, 4, 3);
    return;
  }

  // Natural hairline & bangs styled per hairStyleId (skipped if bald or wearing closed headgear)
  const hairStyle = options.hairStyleId ?? preset.defaultHairStyle;
  if (!options.hideHairline && hairStyle !== 'bald') {
    ctx.fillStyle = hairStr;
    if (hairStyle === 'buzz') {
      ctx.fillStyle = rgbStr((hr + sr * 2) / 3, (hg + sg * 2) / 3, (hb + sb * 2) / 3);
      ctx.fillRect(0, 0, 16, 2);
      ctx.fillStyle = hairStr;
      ctx.fillRect(0, 0, 16, 1);
    } else if (hairStyle === 'frontier_part') {
      ctx.fillRect(0, 0, 16, 2);
      ctx.fillRect(0, 2, 10, 1);
      ctx.fillRect(13, 2, 3, 1);
      ctx.fillRect(0, 3, 2, 3);
      ctx.fillRect(14, 3, 2, 3);
      ctx.fillStyle = hairHiStr;
      ctx.fillRect(2, 1, 5, 1);
      ctx.fillStyle = hairDarkStr;
      ctx.fillRect(10, 2, 2, 1);
    } else if (hairStyle === 'slicked_back') {
      ctx.fillRect(0, 0, 16, 2);
      ctx.fillRect(0, 2, 2, 4);
      ctx.fillRect(14, 2, 2, 4);
      ctx.fillStyle = hairHiStr;
      ctx.fillRect(3, 0, 3, 1);
      ctx.fillRect(9, 0, 3, 1);
    } else if (hairStyle === 'shaggy' || hairStyle === 'wild_long') {
      ctx.fillRect(0, 0, 16, 3);
      ctx.fillRect(0, 3, 3, 2);
      ctx.fillRect(5, 3, 2, 1);
      ctx.fillRect(10, 3, 2, 1);
      ctx.fillRect(13, 3, 3, 2);
      ctx.fillRect(0, 4, 2, 6);
      ctx.fillRect(14, 4, 2, 6);
      ctx.fillStyle = hairHiStr;
      ctx.fillRect(2, 1, 4, 1);
      ctx.fillRect(11, 1, 3, 1);
    } else if (hairStyle === 'bob_cut') {
      ctx.fillRect(0, 0, 16, 3);
      ctx.fillRect(0, 3, 2, 11);
      ctx.fillRect(14, 3, 2, 11);
      ctx.fillStyle = hairDarkStr;
      ctx.fillRect(1, 3, 1, 10);
      ctx.fillRect(14, 3, 1, 10);
      ctx.fillStyle = hairHiStr;
      ctx.fillRect(3, 1, 6, 1);
    } else if (hairStyle === 'ponytail' || hairStyle === 'braid_back') {
      ctx.fillRect(0, 0, 16, 2);
      ctx.fillRect(0, 2, 3, 2);
      ctx.fillRect(13, 2, 3, 2);
      ctx.fillRect(0, 4, 1, 4);
      ctx.fillRect(15, 4, 1, 4);
      ctx.fillStyle = hairHiStr;
      ctx.fillRect(4, 0, 5, 1);
    } else {
      // short_crop
      ctx.fillRect(0, 0, 16, 3);
      ctx.fillRect(0, 3, 2, 3);
      ctx.fillRect(14, 3, 2, 3);
      ctx.fillStyle = hairHiStr;
      ctx.fillRect(3, 1, 4, 1);
    }
  }

  // Soft blush on feminine presets
  if (preset.blushHex !== undefined) {
    const [br, bg, bb] = hexToRgb(preset.blushHex);
    ctx.fillStyle = rgbStr((br + sr * 2) / 3, (bg + sg * 2) / 3, (bb + sb * 2) / 3);
    ctx.fillRect(2, 9, 2, 1);
    ctx.fillRect(12, 9, 2, 1);
  }

  // Freckles
  if (preset.hasFreckles) {
    ctx.fillStyle = rgbStr(shr - 10, shg - 14, shb - 14);
    ctx.fillRect(3, 9, 1, 1);
    ctx.fillRect(5, 9, 1, 1);
    ctx.fillRect(4, 10, 1, 1);
    ctx.fillRect(10, 9, 1, 1);
    ctx.fillRect(12, 9, 1, 1);
    ctx.fillRect(11, 10, 1, 1);
  }

  // Eyebrows (softly blended with natural brow ridge tone)
  const browStr = rgbStr(hr * 0.72 + shr * 0.28, hg * 0.72 + shg * 0.28, hb * 0.72 + shb * 0.28);
  ctx.fillStyle = browStr;
  if (preset.thickBrows) {
    ctx.fillRect(3, 5, 4, 1);
    ctx.fillRect(9, 5, 4, 1);
  } else {
    ctx.fillRect(3, 5, 3, 1);
    ctx.fillRect(10, 5, 3, 1);
  }

  // Grounded, realistic voxel eyes (natural socket line, muted sclera, focused iris, subtle catchlight)
  const lidShade = rgbStr(shr * 0.72 + hr * 0.28, shg * 0.72 + hg * 0.28, shb * 0.72 + hb * 0.28);
  ctx.fillStyle = lidShade;
  ctx.fillRect(3, 6, 3, 1);
  ctx.fillRect(10, 6, 3, 1);
  ctx.fillStyle = '#d9d2c5';
  ctx.fillRect(3, 7, 3, 1);
  ctx.fillRect(10, 7, 3, 1);
  ctx.fillStyle = rgbStr(er * 0.85, eg * 0.85, eb * 0.85);
  ctx.fillRect(4, 7, 1, 1);
  ctx.fillRect(11, 7, 1, 1);
  ctx.fillStyle = rgbStr(er * 0.45 + 18, eg * 0.45 + 18, eb * 0.45 + 20);
  ctx.fillRect(5, 7, 1, 1);
  ctx.fillRect(10, 7, 1, 1);
  // Subtle upper-lid lash darkening for feminine presets without cartoonish solid bars
  if (preset.hasLashes) {
    ctx.fillStyle = rgbStr(hr * 0.4 + 22, hg * 0.4 + 18, hb * 0.4 + 16);
    ctx.fillRect(2, 6, 4, 1);
    ctx.fillRect(10, 6, 4, 1);
  }

  // Natural sculpted nose bridge & tip shadow
  ctx.fillStyle = rgbStr(hlr * 0.55 + sr * 0.45, hlg * 0.55 + sg * 0.45, hlb * 0.55 + sb * 0.45);
  ctx.fillRect(7, 7, 1, 2);
  ctx.fillStyle = rgbStr(shr * 0.65 + sr * 0.35, shg * 0.65 + sg * 0.35, shb * 0.65 + sb * 0.35);
  ctx.fillRect(8, 8, 1, 2);
  ctx.fillStyle = rgbStr(shr - 14, shg - 14, shb - 12);
  ctx.fillRect(7, 10, 2, 1);

  // Subtle crease/smudge details
  if (preset.cheekMark === 'crease') {
    ctx.fillStyle = rgbStr(shr - 6, shg - 6, shb - 6);
    ctx.fillRect(2, 8, 1, 1);
    ctx.fillRect(13, 8, 1, 1);
  } else if (preset.cheekMark === 'smudge') {
    ctx.fillStyle = 'rgba(42, 34, 28, 0.35)';
    ctx.fillRect(11, 9, 2, 1);
    ctx.fillRect(12, 10, 1, 1);
  }

  // Facial hair
  const hasBeard = options.hasBeardOverride ?? preset.hasBeard;
  if (hasBeard) {
    ctx.fillStyle = hairStr;
    ctx.fillRect(2, 11, 12, 5);
    ctx.fillRect(3, 10, 10, 2);
    ctx.fillStyle = hairDarkStr;
    ctx.fillRect(2, 14, 12, 2);
  } else if (preset.hasGoatee) {
    ctx.fillStyle = hairStr;
    ctx.fillRect(5, 11, 6, 1);
    ctx.fillRect(5, 12, 1, 3);
    ctx.fillRect(10, 12, 1, 3);
    ctx.fillRect(6, 13, 4, 3);
  } else if (preset.hasStubble) {
    ctx.fillStyle = rgbStr((sr * 2 + hr) / 3, (sg * 2 + hg) / 3, (sb * 2 + hb) / 3);
    for (let y = 11; y <= 15; y++) {
      for (let x = 2; x <= 13; x++) {
        if ((x + y) % 2 === 0 || y >= 14) ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Mouth / lips (blended naturally with surrounding skin tone)
  ctx.fillStyle = rgbStr(lr * 0.62 + sr * 0.38, lg * 0.62 + sg * 0.38, lb * 0.62 + sb * 0.38);
  ctx.fillRect(6, 12, 4, 1);
  if (preset.gender === 'female') {
    ctx.fillStyle = rgbStr(lr * 0.58 + hlr * 0.42, lg * 0.58 + hlg * 0.42, lb * 0.58 + hlb * 0.42);
    ctx.fillRect(7, 13, 2, 1);
  } else {
    ctx.fillStyle = rgbStr(shr * 0.55 + sr * 0.45, shg * 0.55 + sg * 0.45, shb * 0.55 + sb * 0.45);
    ctx.fillRect(6, 13, 4, 1);
  }

  // Optional scar (player-only; NPCs always pass hasScarOverride: false)
  if (options.hasScarOverride ?? preset.hasScar) {
    const sv = preset.scarVariant ?? 'cheek';
    const scarDark = '#8b453e';
    const scarMid = '#9c524a';
    const scarHi = rgbStr(hr + 6, hg - 8, hb - 8);
    if (sv === 'brow') {
      // Diagonal cut through right brow into upper cheek
      ctx.fillStyle = scarMid;
      ctx.fillRect(4, 3, 1, 2);
      ctx.fillRect(5, 5, 1, 2);
      ctx.fillRect(6, 7, 1, 2);
      ctx.fillStyle = scarDark;
      ctx.fillRect(5, 6, 1, 1);
      ctx.fillStyle = scarHi;
      ctx.fillRect(4, 5, 1, 1);
    } else if (sv === 'bridge') {
      // Crisp battle scar across the nose bridge & left cheekbone
      ctx.fillStyle = scarMid;
      ctx.fillRect(6, 8, 4, 1);
      ctx.fillRect(9, 9, 2, 1);
      ctx.fillRect(5, 7, 1, 1);
      ctx.fillStyle = scarDark;
      ctx.fillRect(7, 8, 2, 1);
      ctx.fillStyle = scarHi;
      ctx.fillRect(6, 9, 2, 1);
    } else if (sv === 'lip') {
      // Vertical slash through cheek & corner of lip
      ctx.fillStyle = scarMid;
      ctx.fillRect(10, 8, 1, 6);
      ctx.fillRect(9, 10, 1, 1);
      ctx.fillStyle = scarDark;
      ctx.fillRect(10, 11, 1, 2);
      ctx.fillStyle = scarHi;
      ctx.fillRect(11, 9, 1, 2);
    } else if (sv === 'jaw') {
      // Sweeping diagonal slash across left cheek & jawline
      ctx.fillStyle = scarMid;
      ctx.fillRect(2, 8, 1, 1);
      ctx.fillRect(3, 9, 1, 2);
      ctx.fillRect(4, 11, 1, 2);
      ctx.fillRect(5, 13, 1, 2);
      ctx.fillStyle = scarDark;
      ctx.fillRect(4, 12, 1, 1);
      ctx.fillStyle = scarHi;
      ctx.fillRect(3, 11, 1, 1);
    } else {
      // Classic Hank / Elena vertical eye-to-cheek scar
      ctx.fillStyle = scarMid;
      ctx.fillRect(11, 4, 1, 7);
      ctx.fillRect(10, 7, 1, 1);
      ctx.fillStyle = scarHi;
      ctx.fillRect(12, 5, 1, 2);
    }
  }

  // Raider warpaint overlay
  if (options.raiderMask === 'warpaint') {
    ctx.fillStyle = '#8e221e';
    ctx.fillRect(2, 8, 4, 2);
    ctx.fillRect(10, 8, 4, 2);
    ctx.fillStyle = '#181414';
    ctx.fillRect(0, 10, 16, 6);
  }

  // Optional goggles (Scrappers / Blacksmiths)
  if (options.hasGoggles) {
    ctx.fillStyle = '#2d2822';
    ctx.fillRect(1, 4, 14, 1);
    ctx.fillRect(2, 5, 5, 4);
    ctx.fillRect(9, 5, 5, 4);
    ctx.fillStyle = '#c9933b';
    ctx.fillRect(3, 6, 3, 2);
    ctx.fillRect(10, 6, 3, 2);
  }
}

/**
 * Generates a tiny crisp data-URL PNG portrait for a face preset + hair selection.
 * Safe to memoize in React components for instant zero-lag preview thumbnails.
 */
const portraitCache = new Map<string, string>();
export function renderAppearancePortraitDataUrl(
  preset: FacePreset,
  hairStyleId: HairStyleId,
  hairColorHex: number,
): string {
  const key = `${preset.id}:${hairStyleId}:${hairColorHex}`;
  const cached = portraitCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  drawFacePixelsToCanvas(ctx, preset, hairColorHex, { hairStyleId });
  const url = c.toDataURL('image/png');
  portraitCache.set(key, url);
  return url;
}

/**
 * Deterministic realistic NPC height scale relative to the player model (1.0).
 * Keeps the player rig completely unchanged while giving settlers & survivors
 * natural human height diversity (~5'2"–5'10" female, ~5'6"–6'3" male).
 */
export function computeNpcHeightScale(idSeed: number, isFemale: boolean): number {
  let h = (Math.imul(idSeed | 0, 1597334677) ^ 0x5bd1e995) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  const u = (h % 10000) / 10000;
  // Slightly bell-shaped curve around the midpoint so extremes are rarer than average
  const u2 = ((Math.imul(h ^ 0x9e3779b9, 3266489917) >>> 0) % 10000) / 10000;
  const bell = (u + u2) * 0.5;
  const min = isFemale ? 0.90 : 0.95;
  const max = isFemale ? 1.02 : 1.08;
  return Number((min + bell * (max - min)).toFixed(3));
}

