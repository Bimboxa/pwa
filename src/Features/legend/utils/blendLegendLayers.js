import {
  LEGEND_FILL_TYPE,
  normalizeLegendFillType,
} from "../constants/legendFillTypes.js";

const FALLBACK_COLOR = "#9e9e9e";

function parseHex(hex) {
  if (typeof hex !== "string") return null;
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function toHex(rgb) {
  return (
    "#" +
    rgb
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  );
}

// Mean of the colors in RGB (invalid colors are skipped).
export function mixHexColors(colors) {
  const rgbs = (colors ?? []).map(parseHex).filter(Boolean);
  if (rgbs.length === 0) return FALLBACK_COLOR;
  const sum = rgbs.reduce((acc, c) => acc.map((v, i) => v + c[i]), [0, 0, 0]);
  return toHex(sum.map((v) => v / rgbs.length));
}

// Superposition of several legend styles on ONE annotation / part (an
// annotation linked to several quantities of the legend's listing):
// - color: mix of every layer's color (the single color of the result —
//   strokes, lines, 3D base color);
// - hasSolid: at least one layer is a plain fill → the surface is filled with
//   `color`; otherwise the surface only carries the textures;
// - patterns: the textures to draw on top of each other, one per distinct
//   (fillType, color) pair, each in its own color;
// - key: stable signature of the result (pattern / texture caches).
//
// layers: [{color, fillType}], in a stable order (tree order of the objects).
export default function blendLegendLayers(layers) {
  const valid = (layers ?? []).filter(Boolean).map((layer) => ({
    color: parseHex(layer.color)
      ? toHex(parseHex(layer.color))
      : FALLBACK_COLOR,
    fillType: normalizeLegendFillType(layer.fillType),
  }));
  if (valid.length === 0) return null;

  const color = mixHexColors(valid.map((layer) => layer.color));
  const hasSolid = valid.some(
    (layer) => layer.fillType === LEGEND_FILL_TYPE.SOLID
  );

  const seen = new Set();
  const patterns = [];
  for (const layer of valid) {
    if (layer.fillType === LEGEND_FILL_TYPE.SOLID) continue;
    const patternKey = `${layer.fillType}:${layer.color}`;
    if (seen.has(patternKey)) continue;
    seen.add(patternKey);
    patterns.push(layer);
  }

  const key = [
    color,
    hasSolid ? "S" : "-",
    ...patterns.map((p) => `${p.fillType}:${p.color}`),
  ].join("|");

  return { color, hasSolid, patterns, key };
}
