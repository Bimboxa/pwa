import { getTracePoint } from "./getBaseMapTrace";

// A piece narrower than this share of the rectangle is a drawing slip (the
// rectangle overshooting the edge of an offset zone): it is left out.
export const MIN_PIECE_RATIO = 0.01;
const SAME_OFFSET = 1e-9;
const TOUCHING = 1e-9;

// A rectangle drawn on the image of a VERTICAL base map (two corners, image
// px) → the two-point lines it stands for on the host (horizontal) base map:
// their ends on the trace, at the abscissas of the rectangle, and its heights.
// The trace is taken AS DRAWN: a rectangle spanning several offset zones is
// cut at their edges, one line per piece, each laid on its own shifted
// segment. Neighbour pieces sharing their offset stay one line; a piece
// narrower than MIN_PIECE_RATIO of the rectangle is dropped.
// - trace: { a, b, normalPxPerM } in host px (getBaseMapTrace).
// - segments: of buildTraceSegments (the full-height ones, BASE / BAND, cut
//   the rectangle; a ZONE segment does not).
// - hostAltitude / topAltitude / bottomAltitude: world altitudes (m) of the
//   host plane and of the image rows 0 / H.
// → [{ points: [{x, y}, {x, y}] (host px), offsetZ, height (m) }], from left
//   to right — empty for an empty rectangle.
export default function getPlanPolylinesFromElevationRect({
  corners,
  imageSize,
  trace,
  segments = [],
  hostAltitude,
  topAltitude,
  bottomAltitude,
}) {
  const [p, q] = corners ?? [];
  const W = imageSize?.width;
  const H = imageSize?.height;
  if (!p || !q || !W || !H || !trace?.a || !trace?.b) return [];
  if (![hostAltitude, topAltitude, bottomAltitude].every(Number.isFinite)) {
    return [];
  }

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const t0 = clamp01(Math.min(p.x, q.x) / W);
  const t1 = clamp01(Math.max(p.x, q.x) / W);
  if (!(t1 > t0)) return [];

  const toAltitude = (y) =>
    topAltitude + (y / H) * (bottomAltitude - topAltitude);
  const low = Math.min(toAltitude(p.y), toAltitude(q.y));
  const high = Math.max(toAltitude(p.y), toAltitude(q.y));

  // the rectangle cut by the full-height segments of the trace
  const chain = segments
    .filter((seg) => seg.kind !== "ZONE")
    .sort((s, r) => s.x0 - r.x0);
  const cut = chain
    .map((seg) => ({
      t0: Math.max(t0, seg.x0),
      t1: Math.min(t1, seg.x1),
      offset: Number(seg.offset) || 0,
    }))
    .filter((piece) => piece.t1 > piece.t0);
  if (cut.length === 0) cut.push({ t0, t1, offset: 0 });

  // neighbours on the same line: one piece
  const pieces = [];
  cut.forEach((piece) => {
    const last = pieces[pieces.length - 1];
    if (
      last &&
      Math.abs(last.offset - piece.offset) < SAME_OFFSET &&
      piece.t0 - last.t1 < TOUCHING
    ) {
      last.t1 = piece.t1;
    } else {
      pieces.push({ ...piece });
    }
  });

  // slips left out — never all of them: the widest piece always stays
  const minWidth = (t1 - t0) * MIN_PIECE_RATIO;
  const widest = pieces.reduce((best, piece) =>
    piece.t1 - piece.t0 > best.t1 - best.t0 ? piece : best
  );
  const kept = pieces.filter(
    (piece) => piece === widest || piece.t1 - piece.t0 >= minWidth
  );

  const round = (v) => Math.round(v * 1000) / 1000;
  return kept.map((piece) => ({
    points: [
      getTracePoint(trace, piece.t0, piece.offset),
      getTracePoint(trace, piece.t1, piece.offset),
    ],
    offsetZ: round(low - hostAltitude),
    height: round(high - low),
  }));
}
