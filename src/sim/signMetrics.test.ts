import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeOctagonVertices,
  HIGHWAY_SIGN_GLYPHS,
  HIGHWAY_SIGN_PLATE,
  HIGHWAY_SIGN_WEAR,
  isInsideOctagonPixel,
  isOctagonBorderPixel,
  mapOctagonUV,
  SHOP_SIGN_PLATE,
  STOP_SIGN_GLYPHS,
  STOP_SIGN_PLATE,
} from './signMetrics';

function glyphBounds(glyphs: typeof HIGHWAY_SIGN_GLYPHS) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const g of glyphs) {
    minX = Math.min(minX, g.ox);
    maxX = Math.max(maxX, g.ox + g.rows[0].length - 1);
    minY = Math.min(minY, g.oy);
    maxY = Math.max(maxY, g.oy + g.rows.length - 1);
  }
  return { minX, maxX, minY, maxY };
}

test('sign plates use unit UVs and closely match canvas aspect ratios', () => {
  for (const spec of [HIGHWAY_SIGN_PLATE, STOP_SIGN_PLATE, SHOP_SIGN_PLATE]) {
    assert.equal(spec.uvMode, 'unit');
    const plateAspect = spec.widthM / spec.heightM;
    const texAspect = spec.texW / spec.texH;
    const relErr = Math.abs(plateAspect - texAspect) / plateAspect;
    assert.ok(relErr < 0.03, `aspect mismatch too large: ${plateAspect.toFixed(3)} vs ${texAspect.toFixed(3)}`);
  }
});

test('highway RTE 28 sign glyphs are symmetrically centered and clear of wear flecks', () => {
  const { texW, texH } = HIGHWAY_SIGN_PLATE;
  const b = glyphBounds(HIGHWAY_SIGN_GLYPHS);
  // Inner area inside 1px border at x=1, x=texW-2, y=1, y=texH-2
  assert.ok(b.minX >= 3 && b.maxX <= texW - 4, `horizontal glyph margin too tight: ${b.minX}..${b.maxX}`);
  assert.ok(b.minY >= 3 && b.maxY <= texH - 4, `vertical glyph margin too tight: ${b.minY}..${b.maxY}`);
  const leftMargin = b.minX - 2;
  const rightMargin = texW - 3 - b.maxX;
  const topMargin = b.minY - 2;
  const bottomMargin = texH - 3 - b.maxY;
  assert.equal(leftMargin, rightMargin, `expected centered X margins, got ${leftMargin} vs ${rightMargin}`);
  assert.equal(topMargin, bottomMargin, `expected centered Y margins, got ${topMargin} vs ${bottomMargin}`);

  // Zero wear pixels overlap any glyph bounding box
  for (const w of HIGHWAY_SIGN_WEAR) {
    const overlapsX = w.x <= b.maxX && w.x + w.w - 1 >= b.minX;
    const overlapsY = w.y <= b.maxY && w.y + w.h - 1 >= b.minY;
    assert.equal(overlapsX && overlapsY, false, `wear rect at (${w.x},${w.y}) overlaps glyph text`);
  }
});

test('stop sign octagon border and STOP glyphs are strictly symmetrical and crisp', () => {
  const { texW, texH } = STOP_SIGN_PLATE;
  assert.equal(texW, texH);
  const b = glyphBounds(STOP_SIGN_GLYPHS);
  assert.equal(b.minX, texW - 1 - b.maxX, 'STOP text must be horizontally centered');
  assert.equal(b.minY, texH - 1 - b.maxY, 'STOP text must be vertically centered');

  // Corner pixels outside the octagon must be clipped (transparent)
  assert.equal(isInsideOctagonPixel(0, 0, texW, 7), false);
  assert.equal(isInsideOctagonPixel(texW - 1, 0, texW, 7), false);
  assert.equal(isInsideOctagonPixel(0, texH - 1, texW, 7), false);
  assert.equal(isInsideOctagonPixel(texW - 1, texH - 1, texW, 7), false);

  // Every glyph pixel lies strictly inside the inset white border
  for (const g of STOP_SIGN_GLYPHS) {
    for (let r = 0; r < g.rows.length; r++) {
      for (let c = 0; c < g.rows[r].length; c++) {
        if (g.rows[r][c] !== '#') continue;
        const px = g.ox + c;
        const py = g.oy + r;
        assert.ok(isInsideOctagonPixel(px, py, texW, 7));
        assert.equal(isOctagonBorderPixel(px - 1, py - 1, texW - 2, 6), false);
      }
    }
  }
});

test('regular octagon geometry has 8 equal sides and unit [0, 1] UVs', () => {
  const size = STOP_SIGN_PLATE.widthM;
  const verts = computeOctagonVertices(size);
  assert.equal(verts.length, 8);
  const edgeLens: number[] = [];
  for (let i = 0; i < verts.length; i++) {
    const [x0, y0] = verts[i];
    const [x1, y1] = verts[(i + 1) % verts.length];
    edgeLens.push(Math.hypot(x1 - x0, y1 - y0));
    const [u, v] = mapOctagonUV(x0, y0, size);
    assert.ok(u >= -1e-9 && u <= 1 + 1e-9, `u out of [0,1]: ${u}`);
    assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `v out of [0,1]: ${v}`);
  }
  const minE = Math.min(...edgeLens);
  const maxE = Math.max(...edgeLens);
  assert.ok(maxE - minE < 1e-6, `octagon edges unequal: ${minE} vs ${maxE}`);
});
