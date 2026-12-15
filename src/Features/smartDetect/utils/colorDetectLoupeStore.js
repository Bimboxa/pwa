// Pixels under the cursor of the « Auto » tool (POLYGON_COLOR_DETECT), pushed
// by the map editor at every mouse move and drawn magnified at the top of
// the drawing helper (CardColorDetectLoupe). Kept out of Redux: one update
// per mouse move, read by a single component.
//
// Snapshot: null (cursor outside the image / tool not armed) or
//   { size, pixels, color }
//   - size: side of the square of source-image pixels (odd, cursor centred)
//   - pixels: Uint8ClampedArray(size * size * 4), RGBA — outside the image:
//     transparent
//   - color: "#rrggbb" a click would pick here (the coloured pixel nearest to
//     the cursor, see detectColorZones), null when there is none

let snapshot = null;
const listeners = new Set();

export function setColorDetectLoupe(next) {
  if (next === snapshot) return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function subscribeColorDetectLoupe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getColorDetectLoupe() {
  return snapshot;
}

// Square of `size` × `size` pixels of `imageData` centred on (cx, cy).
export function readLoupePixels(imageData, cx, cy, size) {
  const { width, height, data } = imageData;
  const half = (size - 1) / 2;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++) {
    const y = cy - half + j;
    if (y < 0 || y >= height) continue;
    for (let i = 0; i < size; i++) {
      const x = cx - half + i;
      if (x < 0 || x >= width) continue;
      const from = (y * width + x) * 4;
      const to = (j * size + i) * 4;
      pixels[to] = data[from];
      pixels[to + 1] = data[from + 1];
      pixels[to + 2] = data[from + 2];
      pixels[to + 3] = data[from + 3];
    }
  }
  return pixels;
}
