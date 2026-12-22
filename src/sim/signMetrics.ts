export interface SignPlateSpec {
  widthM: number;
  heightM: number;
  depthM: number;
  texW: number;
  texH: number;
  uvMode: 'unit';
}

/**
 * Exact 1:1 plate-to-canvas specs for stenciled road & storefront signs.
 * These MUST use unit [0, 1] x [0, 1] UVs (never tiling world-meter UVs),
 * otherwise the artwork gets cropped, stretched, and pushed to one side.
 */
export const HIGHWAY_SIGN_PLATE: SignPlateSpec = {
  widthM: 1.0,
  heightM: 0.34,
  depthM: 0.006,
  texW: 38,
  texH: 13,
  uvMode: 'unit',
};

export const STOP_SIGN_PLATE: SignPlateSpec = {
  widthM: 0.56,
  heightM: 0.56,
  depthM: 0.006,
  texW: 25,
  texH: 25,
  uvMode: 'unit',
};

export const SHOP_SIGN_PLATE: SignPlateSpec = {
  widthM: 1.54,
  heightM: 0.42,
  depthM: 0.02,
  texW: 104,
  texH: 28,
  uvMode: 'unit',
};

export interface PixelGlyphPlacement {
  label: string;
  ox: number;
  oy: number;
  rows: string[];
}

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

export const HIGHWAY_SIGN_GLYPHS: PixelGlyphPlacement[] = [
  { label: 'R', ox: 5, oy: 4, rows: ['###', '#.#', '##.', '#.#', '#.#'] },
  { label: 'T', ox: 9, oy: 4, rows: ['###', '.#.', '.#.', '.#.', '.#.'] },
  { label: 'E', ox: 13, oy: 4, rows: ['###', '#..', '##.', '#..', '###'] },
  { label: '2', ox: 18, oy: 4, rows: ['###', '..#', '###', '#..', '###'] },
  { label: '8', ox: 22, oy: 4, rows: ['###', '#.#', '###', '#.#', '###'] },
  { label: 'arrow', ox: 28, oy: 4, rows: ['..#..', '...#.', '#####', '...#.', '..#..'] },
];

/** Subtle weathering flecks strictly clear of every glyph bounding box. */
export const HIGHWAY_SIGN_WEAR: PixelRect[] = [
  { x: 0, y: 11, w: 1, h: 2, color: '#8f6c22' },
  { x: 37, y: 0, w: 1, h: 2, color: '#8f6c22' },
  { x: 2, y: 2, w: 2, h: 1, color: '#9e7d26' },
  { x: 34, y: 10, w: 2, h: 1, color: '#784925' },
  { x: 2, y: 10, w: 2, h: 1, color: '#784925' },
  { x: 33, y: 2, w: 3, h: 1, color: '#9e7d26' },
  { x: 1, y: 12, w: 4, h: 1, color: '#6b4222' },
  { x: 31, y: 12, w: 5, h: 1, color: '#6b4222' },
];

export const STOP_SIGN_GLYPHS: PixelGlyphPlacement[] = [
  { label: 'S', ox: 5, oy: 9, rows: ['###', '#..', '#..', '###', '..#', '..#', '###'] },
  { label: 'T', ox: 9, oy: 9, rows: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '.#.'] },
  { label: 'O', ox: 13, oy: 9, rows: ['###', '#.#', '#.#', '#.#', '#.#', '#.#', '###'] },
  { label: 'P', ox: 17, oy: 9, rows: ['###', '#.#', '#.#', '###', '#..', '#..', '#..'] },
];

/** Returns true when pixel (x, y) lies inside the 25x25 octagon with given corner chamfer. */
export function isInsideOctagonPixel(x: number, y: number, size: number, chamfer: number): boolean {
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  const max = size - 1;
  if (x + y < chamfer) return false;
  if (max - x + y < chamfer) return false;
  if (x + max - y < chamfer) return false;
  if (max - x + max - y < chamfer) return false;
  return true;
}

/** Returns true when pixel (x, y) lies on the crisp 1px perimeter ring of the octagon. */
export function isOctagonBorderPixel(x: number, y: number, size: number, chamfer: number): boolean {
  if (!isInsideOctagonPixel(x, y, size, chamfer)) return false;
  const max = size - 1;
  return (
    x === 0 ||
    y === 0 ||
    x === max ||
    y === max ||
    x + y === chamfer ||
    max - x + y === chamfer ||
    x + max - y === chamfer ||
    max - x + max - y === chamfer
  );
}

/** Regular flat-topped / vertical-sided octagon centered at (0, 0) spanning [-sizeM/2, +sizeM/2]. */
export function computeOctagonVertices(sizeM: number): Array<[number, number]> {
  const half = sizeM * 0.5;
  const c = half * (Math.SQRT2 - 1);
  return [
    [-c, half],
    [c, half],
    [half, c],
    [half, -c],
    [c, -half],
    [-c, -half],
    [-half, -c],
    [-half, c],
  ];
}

/** Exact normalized [0, 1] x [0, 1] planar UV coordinates for an octagon vertex. */
export function mapOctagonUV(x: number, y: number, sizeM: number): [number, number] {
  return [x / sizeM + 0.5, y / sizeM + 0.5];
}
