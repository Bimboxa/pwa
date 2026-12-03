// Layout of rectangular plates (lx × ly, meters) on a surface of revolution,
// computed in its chart (createRevolutionChart): rows follow the parallels,
// each `ly` high along the profile; inside a row the plates follow one
// another around the axis.
//
// Two ways to bend a flat plate onto a row whose radius varies:
//
//   - overlap = false (« surface conservée »): the plate is the chart cell
//     [s0, s1] × Δφ with Δφ = lx·h / ∫r ds — its area is exactly lx × h, it
//     is stretched where the row is wide and compressed where it is narrow
//     (`stretchMin` / `stretchMax`). Plates are edge to edge, no gap.
//   - overlap = true (« avec recouvrement »): the plate keeps its true width
//     lx on every parallel (half angle lx / 2r(s) around its centre) and the
//     pitch is Δφ = lx / r_max — edge to edge where the row is the widest,
//     overlapping elsewhere (`overlapMax`), so the whole row is covered.
//
// The anchor is one CORNER of a plate (`corner`, see SURFACE_LAYOUT_CORNERS)
// placed at `anchor` {s, phi}. Its row gives the row boundaries; the low-φ
// edge of its cell is the seam every row starts from. The last plate of a
// row (closing the turn, or reaching the end of a partial revolution) and
// the rows reaching the ends of the profile are cut.
//
// A plate: {
//   row, col, s0, s1,
//   centerLow, centerHigh,      // φ centres of its low / high edges (equal
//                               // but for the closing plate of an overlap row)
//   pitch,                      // Δφ of its row
//   lx,                         // true width (overlap) | null (cell plate)
//   clipLow, clipHigh,          // φ bounds (partial revolution) | null
//   isCut, isAnchor,
// }
// `getPlateEdges(chart, plate, s)` gives its [φ_low, φ_high] at abscissa s.
//
// Pure (no three.js), node-testable.

const TWO_PI = Math.PI * 2;
// Rows / plates thinner than this (m) are dropped.
const MIN_SIZE_M = 1e-3;
const DEFAULT_MAX_PLATES = 3000;

// Anchor corner: which corner of the anchor plate sits on the anchor point.
export const SURFACE_LAYOUT_CORNERS = [
  { key: "S_LOW_PHI_LOW", sHigh: false, phiHigh: false },
  { key: "S_LOW_PHI_HIGH", sHigh: false, phiHigh: true },
  { key: "S_HIGH_PHI_HIGH", sHigh: true, phiHigh: true },
  { key: "S_HIGH_PHI_LOW", sHigh: true, phiHigh: false },
];

// Half angular width of a plate at abscissa s.
function halfWidthAt(chart, plate, s) {
  if (plate.lx === null) return plate.pitch / 2;
  const r = chart.radiusAt(s);
  return r > 1e-6 ? Math.min(Math.PI, plate.lx / (2 * r)) : Math.PI;
}

export function getPlateEdges(chart, plate, s) {
  const half = halfWidthAt(chart, plate, s);
  let low = plate.centerLow - half;
  let high = plate.centerHigh + half;
  if (plate.clipLow !== null && low < plate.clipLow) low = plate.clipLow;
  if (plate.clipHigh !== null && high > plate.clipHigh) high = plate.clipHigh;
  return [low, Math.max(low, high)];
}

// Abscissas at which a plate is sampled: its ends, the profile samples in
// between, and — where the radius varies along a segment (true-width plate:
// its edges are curved in the chart) — a few extra stops.
export function getPlateStops(chart, plate) {
  const base = [plate.s0, ...chart.breaksBetween(plate.s0, plate.s1), plate.s1];
  if (plate.lx === null) return base;
  const out = [base[0]];
  for (let i = 0; i < base.length - 1; i++) {
    const a = base[i];
    const b = base[i + 1];
    const ra = chart.radiusAt(a);
    const rb = chart.radiusAt(b);
    const rMin = Math.min(ra, rb);
    const steps =
      rMin > 1e-6
        ? Math.min(8, Math.max(1, Math.ceil(Math.abs(rb - ra) / (0.03 * rMin))))
        : 8;
    for (let k = 1; k <= steps; k++) out.push(a + ((b - a) * k) / steps);
  }
  return out;
}

// Area of a plate on the true surface (Simpson per stop interval: the
// integrand width(s)·r(s) is smooth between two stops).
export function getPlateArea(chart, plate) {
  const stops = getPlateStops(chart, plate);
  const f = (s) => {
    const [low, high] = getPlateEdges(chart, plate, s);
    return (high - low) * chart.radiusAt(s);
  };
  let area = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    area += ((b - a) / 6) * (f(a) + 4 * f((a + b) / 2) + f(b));
  }
  return area;
}

export default function computeSurfaceLayout({
  chart,
  lx,
  ly,
  anchor,
  corner = 0,
  overlap = false,
  maxPlates = DEFAULT_MAX_PLATES,
}) {
  if (!chart || !(lx > MIN_SIZE_M) || !(ly > MIN_SIZE_M) || !anchor) {
    return null;
  }
  const cornerDef = SURFACE_LAYOUT_CORNERS[corner] ?? SURFACE_LAYOUT_CORNERS[0];
  const length = chart.length;
  const anchorS = Math.min(length, Math.max(0, anchor.s));
  const anchorPhi = chart.isFullTurn
    ? anchor.phi
    : Math.min(chart.phiMax, Math.max(chart.phiMin, anchor.phi));

  // Rows: row 0 holds the anchor plate.
  const base = cornerDef.sHigh ? anchorS - ly : anchorS;
  const rowMin = Math.floor((0 - base) / ly + 1e-9);
  const rowMax = Math.ceil((length - base) / ly - 1e-9) - 1;

  const describeRow = (index) => {
    const s0 = Math.max(0, base + index * ly);
    const s1 = Math.min(length, base + (index + 1) * ly);
    const height = s1 - s0;
    if (!(height > MIN_SIZE_M)) return null;
    const { min: rMin, max: rMax } = chart.radiusRange(s0, s1);
    if (!(rMax > 1e-6)) return null;
    const rMean = chart.radiusIntegral(s0, s1) / height;
    const pitch = overlap ? lx / rMax : lx / rMean;
    return {
      index,
      s0,
      s1,
      height,
      rMin,
      rMax,
      rMean,
      pitch: Math.min(TWO_PI, pitch),
      isCut: height < ly - MIN_SIZE_M,
    };
  };

  const rows = [];
  for (let index = rowMin; index <= rowMax; index++) {
    const row = describeRow(index);
    if (row) rows.push(row);
  }
  const anchorRow = rows.find((row) => row.index === 0);
  if (!anchorRow) return null;

  // Seam: low-φ edge of the anchor plate's cell.
  const anchorPlate = { lx: overlap ? lx : null, pitch: anchorRow.pitch };
  const anchorHalf = halfWidthAt(chart, anchorPlate, anchorS);
  const anchorCenter = cornerDef.phiHigh
    ? anchorPhi - anchorHalf
    : anchorPhi + anchorHalf;
  const seam = anchorCenter - anchorRow.pitch / 2;

  const plates = [];
  let cutCount = 0;
  let stretchMin = 0;
  let stretchMax = 0;
  let overlapMax = 0;
  let tooMany = false;

  for (const row of rows) {
    const pitch = row.pitch;
    let colMin = 0;
    let colMax;
    let closing = null;
    if (chart.isFullTurn) {
      const count = Math.max(1, Math.ceil(TWO_PI / pitch - 1e-9));
      colMax = count - 1;
      const excess = count * pitch - TWO_PI;
      if (excess * row.rMax > MIN_SIZE_M) closing = { col: colMax, excess };
    } else {
      colMin = Math.floor((chart.phiMin - seam) / pitch + 1e-9);
      colMax = Math.ceil((chart.phiMax - seam) / pitch - 1e-9) - 1;
    }
    if (plates.length + (colMax - colMin + 1) > maxPlates) {
      tooMany = true;
      break;
    }

    for (let col = colMin; col <= colMax; col++) {
      const center = seam + (col + 0.5) * pitch;
      const plate = {
        row: row.index,
        col,
        s0: row.s0,
        s1: row.s1,
        centerLow: center,
        centerHigh: center,
        pitch,
        lx: overlap ? lx : null,
        clipLow: chart.isFullTurn ? null : chart.phiMin,
        clipHigh: chart.isFullTurn ? null : chart.phiMax,
        isCut: row.isCut,
        isAnchor: row.index === 0 && col === 0,
      };
      if (closing && col === closing.col) {
        // Closing plate of a full turn: its high edge stops where the first
        // plate of the row starts (same overlap as between two neighbors).
        plate.isCut = true;
        if (overlap) plate.centerHigh = center - closing.excess;
        else plate.clipHigh = seam + TWO_PI;
      }
      if (!chart.isFullTurn) {
        const cellLow = seam + col * pitch;
        const cellHigh = cellLow + pitch;
        if (
          (chart.phiMin - cellLow) * row.rMax > MIN_SIZE_M ||
          (cellHigh - chart.phiMax) * row.rMax > MIN_SIZE_M
        ) {
          plate.isCut = true;
        }
        // Nothing left of the plate inside the revolution.
        const [low, high] = getPlateEdges(chart, plate, (row.s0 + row.s1) / 2);
        if ((high - low) * row.rMax < MIN_SIZE_M) continue;
      }
      if (plate.isCut) cutCount += 1;
      plates.push(plate);
    }

    if (overlap) {
      overlapMax = Math.max(overlapMax, lx * (1 - row.rMin / row.rMax));
    } else {
      stretchMin = Math.min(stretchMin, row.rMin / row.rMean - 1);
      stretchMax = Math.max(stretchMax, row.rMax / row.rMean - 1);
    }
  }

  return {
    plates,
    rows,
    seam,
    lx,
    ly,
    overlap,
    count: plates.length,
    cutCount,
    stretchMin,
    stretchMax,
    overlapMax,
    tooMany,
  };
}
