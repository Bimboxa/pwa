// Colour ramps of the value maps. Pure.

// [position 0..1, r, g, b]
const STOPS = {
  // negative: blue — zero: near white — positive: red
  DIVERGING: [
    [0, 33, 74, 160],
    [0.25, 96, 150, 215],
    [0.5, 247, 247, 247],
    [0.75, 232, 122, 96],
    [1, 165, 22, 38],
  ],
  // low: pale yellow — high: dark blue
  SEQUENTIAL: [
    [0, 255, 250, 205],
    [0.3, 140, 210, 180],
    [0.65, 45, 140, 190],
    [1, 20, 45, 120],
  ],
};

const LUT_SIZE = 256;
const lutCache = {};

// Uint8Array of LUT_SIZE × 3 (r, g, b).
export function getPaletteLut(palette) {
  const key = STOPS[palette] ? palette : "DIVERGING";
  if (lutCache[key]) return lutCache[key];
  const stops = STOPS[key];
  const lut = new Uint8Array(LUT_SIZE * 3);
  for (let i = 0; i < LUT_SIZE; i++) {
    const t = i / (LUT_SIZE - 1);
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k += 1;
    const a = stops[k];
    const b = stops[k + 1];
    const u = Math.min(Math.max((t - a[0]) / (b[0] - a[0]), 0), 1);
    for (let c = 0; c < 3; c++)
      lut[3 * i + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * u);
  }
  lutCache[key] = lut;
  return lut;
}

export function getPaletteCssGradient(palette) {
  const stops = STOPS[palette] ?? STOPS.DIVERGING;
  return `linear-gradient(to right, ${stops
    .map(([t, r, g, b]) => `rgb(${r}, ${g}, ${b}) ${Math.round(t * 100)}%`)
    .join(", ")})`;
}

// Range of a field over several maps → what the legend shows and the colour
// scale spans. `domain` is symmetric around zero for a DIVERGING palette (so
// zero is always the neutral colour). Null without any finite value.
export function getValueMapRange(valueArrays, palette) {
  let min = Infinity;
  let max = -Infinity;
  for (const values of valueArrays ?? []) {
    if (!values) continue;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!(min <= max)) return null;
  if (palette === "SEQUENTIAL")
    return { min, max, domain: max > min ? [min, max] : [min, min + 1] };
  const bound = Math.max(Math.abs(min), Math.abs(max)) || 1;
  return { min, max, domain: [-bound, bound] };
}
