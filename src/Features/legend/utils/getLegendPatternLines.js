import { LEGEND_FILL_TYPE } from "../constants/legendFillTypes.js";

// Line segments of ONE tile of a legend texture, in tile units [0..1]
// ([x1, y1, x2, y2], y down). The tile repeats in both directions; the
// diagonal hatches carry their two corner pieces so the lines stay continuous
// across the tile borders. SOLID (and unknown types) → null: no pattern.
//
// Shared by the 2D SVG patterns, the swatches and the 3D canvas texture, so
// the three always draw the same texture.
const HALF = 0.22; // half size of a grid mark, in tile units
const DIAG = HALF * Math.SQRT1_2;

const PLUS = [
  [0.5 - HALF, 0.5, 0.5 + HALF, 0.5],
  [0.5, 0.5 - HALF, 0.5, 0.5 + HALF],
];

const LINES_BY_TYPE = {
  // "/" — rising to the right
  [LEGEND_FILL_TYPE.HATCHING]: [
    [0, 1, 1, 0],
    [-0.5, 0.5, 0.5, -0.5],
    [0.5, 1.5, 1.5, 0.5],
  ],
  // "\" — falling to the right
  [LEGEND_FILL_TYPE.HATCHING_LEFT]: [
    [0, 0, 1, 1],
    [-0.5, 0.5, 0.5, 1.5],
    [0.5, -0.5, 1.5, 0.5],
  ],
  [LEGEND_FILL_TYPE.GRID_PLUS]: PLUS,
  [LEGEND_FILL_TYPE.GRID_MINUS]: [PLUS[0]],
  [LEGEND_FILL_TYPE.GRID_STAR]: [
    ...PLUS,
    [0.5 - DIAG, 0.5 - DIAG, 0.5 + DIAG, 0.5 + DIAG],
    [0.5 - DIAG, 0.5 + DIAG, 0.5 + DIAG, 0.5 - DIAG],
  ],
};

export default function getLegendPatternLines(fillType) {
  return LINES_BY_TYPE[fillType] ?? null;
}

// SVG path data of the tile, scaled to `size` px.
export function getLegendPatternPathD(fillType, size) {
  const lines = getLegendPatternLines(fillType);
  if (!lines) return null;
  const r = (v) => Math.round(v * size * 100) / 100;
  return lines
    .map(([x1, y1, x2, y2]) => `M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}`)
    .join("");
}
