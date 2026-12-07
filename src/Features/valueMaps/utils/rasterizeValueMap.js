import { getPaletteLut } from "./valueMapPalettes.js";

// Longest side of the picture, in px: enough for a smooth map at usual
// zooms, small enough to be drawn in a few tens of ms.
const MAX_SIDE = 1400;
const EDGE_EPSILON = -1e-4;

export function getValueMapBounds(nodes) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < nodes.length; i += 2) {
    if (nodes[i] < x0) x0 = nodes[i];
    if (nodes[i] > x1) x1 = nodes[i];
    if (nodes[i + 1] < y0) y0 = nodes[i + 1];
    if (nodes[i + 1] > y1) y1 = nodes[i + 1];
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

// Colours of a field over the mesh: each triangle is filled with the value
// interpolated between its three nodes (barycentric), mapped on the palette
// over `domain` = [low, high]. Returns { pixels: Uint8ClampedArray (RGBA),
// width, height, bounds } with `bounds` the covered rectangle in METERS, or
// null when there is nothing to draw. Pure (no canvas): see
// valueMapToDataUrl for the picture.
export function rasterizeValueMap({ nodes, triangles, values, domain, palette }) {
  if (!nodes?.length || !triangles?.length || !values?.length) return null;
  const bounds = getValueMapBounds(nodes);
  if (!(bounds.width > 0) || !(bounds.height > 0)) return null;

  const scale = MAX_SIDE / Math.max(bounds.width, bounds.height);
  const width = Math.max(1, Math.ceil(bounds.width * scale));
  const height = Math.max(1, Math.ceil(bounds.height * scale));
  const pixels = new Uint8ClampedArray(width * height * 4);
  const lut = getPaletteLut(palette);
  const [low, high] = domain;
  const span = high - low || 1;

  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t];
    const b = triangles[t + 1];
    const c = triangles[t + 2];
    const va = values[a];
    const vb = values[b];
    const vc = values[c];
    if (Number.isNaN(va) || Number.isNaN(vb) || Number.isNaN(vc)) continue;

    // node -> picture px (pixel centres at +0.5)
    const ax = (nodes[2 * a] - bounds.x) * scale;
    const ay = (nodes[2 * a + 1] - bounds.y) * scale;
    const bx = (nodes[2 * b] - bounds.x) * scale;
    const by = (nodes[2 * b + 1] - bounds.y) * scale;
    const cx = (nodes[2 * c] - bounds.x) * scale;
    const cy = (nodes[2 * c + 1] - bounds.y) * scale;

    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area) continue;
    const inv = 1 / area;

    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx) - 0.5));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy) - 0.5));

    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv;
        if (wa < EDGE_EPSILON) continue;
        const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv;
        if (wb < EDGE_EPSILON) continue;
        const wc = 1 - wa - wb;
        if (wc < EDGE_EPSILON) continue;

        const value = wa * va + wb * vb + wc * vc;
        let index = Math.round(((value - low) / span) * 255);
        if (index < 0) index = 0;
        else if (index > 255) index = 255;
        const o = (y * width + x) * 4;
        pixels[o] = lut[3 * index];
        pixels[o + 1] = lut[3 * index + 1];
        pixels[o + 2] = lut[3 * index + 2];
        pixels[o + 3] = 255;
      }
    }
  }

  return { pixels, width, height, bounds };
}

// Value interpolated at (x, y) meters, or null outside the mesh.
export function getValueMapValueAt({ nodes, triangles, values }, x, y) {
  if (!nodes || !triangles || !values) return null;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t];
    const b = triangles[t + 1];
    const c = triangles[t + 2];
    const ax = nodes[2 * a];
    const ay = nodes[2 * a + 1];
    const bx = nodes[2 * b];
    const by = nodes[2 * b + 1];
    const cx = nodes[2 * c];
    const cy = nodes[2 * c + 1];
    if (
      (x < ax && x < bx && x < cx) ||
      (x > ax && x > bx && x > cx) ||
      (y < ay && y < by && y < cy) ||
      (y > ay && y > by && y > cy)
    )
      continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area) continue;
    const wa = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
    if (wa < EDGE_EPSILON) continue;
    const wb = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
    if (wb < EDGE_EPSILON) continue;
    const wc = 1 - wa - wb;
    if (wc < EDGE_EPSILON) continue;
    const value = wa * values[a] + wb * values[b] + wc * values[c];
    return Number.isNaN(value) ? null : value;
  }
  return null;
}

// Browser only: the rasterized map as a PNG data URL (for an SVG <image>).
export function valueMapToDataUrl(raster) {
  if (!raster) return null;
  const canvas = document.createElement("canvas");
  canvas.width = raster.width;
  canvas.height = raster.height;
  const context = canvas.getContext("2d");
  context.putImageData(
    new ImageData(raster.pixels, raster.width, raster.height),
    0,
    0
  );
  return canvas.toDataURL("image/png");
}
