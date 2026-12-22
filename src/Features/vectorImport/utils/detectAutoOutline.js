// « Contour auto » (AUTO_OUTLINE command) — pure geometry.
//
// Reads the OUTER walls of the main building drawn by the vectors of a base
// map, as bands (STRIP) as continuous as possible, whose main line runs on
// the INNER face of the wall:
//
//   1. Walls — the wall pieces of « Ligne auto » (prepareAutoLines: two
//      parallel lines, the thickness of a piece is the distance to the
//      neighbouring parallel line). A piece may be as short as half its
//      thickness: the contour runs through short wall stubs (a facade
//      stopping against a wall that turns right after).
//   2. Outside — every piece is painted on a grid as a solid band (collinear
//      pieces of the same thickness are bridged across the openings first).
//      What a flood started outside reaches is the exterior; the largest
//      enclosed component is the main building (utils/createOutlineRaster).
//   3. Outer walls — the part of a piece with the exterior on ONE face and
//      the main building on the other. The path of its band is put on the
//      face of the building side.
//   4. Mask, then joining, with the code of « Ligne auto ». Collinear bands
//      are also merged across the openings of the facade (doors, windows):
//      a gap is bridged when the exterior runs along it on the band side.
//      Two ends also meet at a corner lying further than the usual corner
//      reach (an inner wall butting against the corner eats the inner
//      faces), as long as the stretched main lines stay inside.
//   5. Last check — a joined band whose main line ended on the exterior face
//      is moved onto its other face, and the joining runs once more.
//   6. Closing — a band whose two ends meet at a corner becomes a CLOSED
//      band (`closeLine`): one vertex at the corner, no overlapping ends.
//      An open band looping onto itself would be filled as a whole by the
//      band renderer (geometry/utils/getStripePolygons).
//
// Everything is in pixels of the 2D editor; `segments` is a flat array
// [ax, ay, bx, by, …] of ALL the vectors (the exterior is read on the whole
// plan). With `rect`, only the outer walls crossing it are returned, and the
// main building is the largest one having a wall in it. No alias imports:
// unit tested with `node --test`.

import createOutlineRaster from "./createOutlineRaster.js";
import {
  addMaskAnnotations,
  clipPieces,
  createCoverage,
  createWalls,
  flipStrip,
  getPieceLength,
  joinWalls,
  offsetAt,
  pointOnAxis,
  prepareAutoLines,
  wallsToLines,
  widthPx,
  AUTO_LINE_DEFAULT_MAX_CM,
  AUTO_LINE_DEFAULT_MIN_CM,
} from "./detectAutoLines.js";

// A wall piece is at least this share of its thickness long (1 for « Ligne
// auto »).
export const AUTO_OUTLINE_MIN_LENGTH_RATIO = 0.5;
// Two ends meet at a corner lying this many maximal thicknesses ahead of
// them at most.
const FAR_CORNER_REACH_RATIO = 3;
// Collinear pieces of the same thickness are bridged across an opening of
// this width at most.
const BRIDGE_GAP_M = 4;
// Closing distances tried (a gap narrower than twice the distance lets the
// exterior in nowhere). The smallest one enclosing about as much as the
// largest is kept: a larger closing only serves a building that leaks.
const CLOSE_DISTANCES_M = [0.15, 0.4, 0.8];
const CLOSE_AREA_RATIO = 0.8;
// The grid is refined down to half the minimal thickness, within this count.
const MAX_CELLS = 4e6;
// A side of a wall is read 1.5 cells (then 2.5) away from its face.
const NEAR_CELLS = 1.5;
const FAR_CELLS = 2.5;
// A gap is bridged when this share of it runs along the exterior.
const BRIDGE_EXTERIOR_RATIO = 0.8;

// helpers

const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

function isInRect(points, rect) {
  if (!rect) return true;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return (
    maxX >= rect.x &&
    minX <= rect.x + rect.width &&
    maxY >= rect.y &&
    minY <= rect.y + rect.height
  );
}

const getAxisPoints = (piece) => [
  pointOnAxis(piece, piece.t0),
  pointOnAxis(piece, (piece.t0 + piece.t1) / 2),
  pointOnAxis(piece, piece.t1),
];

// Solid bands of the walls: one quad per segment of each axis, stretched by
// the thickness past the ends of the wall (the corners close).
function getWallQuads(walls, meterByPx, cellSize) {
  const quads = [];
  for (const wall of walls) {
    const half = widthPx(wall, meterByPx) / 2;
    const { points } = wall;
    for (let k = 0; k < points.length - 1; k++) {
      const p = points[k];
      const q = points[k + 1];
      const len = dist(p, q);
      if (len < 1e-9) continue;
      const dx = (q.x - p.x) / len;
      const dy = (q.y - p.y) / len;
      const before = k === 0 ? 2 * half : cellSize;
      const after = k === points.length - 2 ? 2 * half : cellSize;
      const ax = p.x - dx * before;
      const ay = p.y - dy * before;
      const bx = q.x + dx * after;
      const by = q.y + dy * after;
      quads.push([
        { x: ax - dy * half, y: ay + dx * half },
        { x: bx - dy * half, y: by + dx * half },
        { x: bx + dy * half, y: by - dx * half },
        { x: ax + dy * half, y: ay - dx * half },
      ]);
    }
  }
  return quads;
}

// The point lying `gap` pixels out of each face of a piece, at abscissa t:
// `ref` out of the reference line (the outer arc), `other` out of the line
// facing it (the inner arc).
function getSidePoints(piece, t, gap) {
  if (piece.arc) {
    const { cx, cy, rOut, rIn } = piece.arc;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const inner = Math.max(0, rIn - gap);
    return {
      ref: { x: cx + (rOut + gap) * cos, y: cy + (rOut + gap) * sin },
      other: { x: cx + inner * cos, y: cy + inner * sin },
    };
  }
  const { ref, side } = piece;
  const x = ref.ax + ref.dx * t;
  const y = ref.ay + ref.dy * t;
  const o = offsetAt(piece.proj, t) + side * gap;
  return {
    ref: { x: x + ref.dy * side * gap, y: y - ref.dx * side * gap },
    other: { x: x - ref.dy * o, y: y + ref.dx * o },
  };
}

// 3. The parts of the pieces lying on the contour of `main`: exterior on one
// face, main building on the other. Returns pieces cut to those parts, with
// `flipFace` true when the exterior is on the reference line.
function getOuterPieces(
  pieces,
  reading,
  main,
  cellSize,
  minPx,
  maxPx,
  minLengthRatio
) {
  const near = NEAR_CELLS * cellSize;
  const far = FAR_CELLS * cellSize;
  const isExterior = (piece, t, face) =>
    [near, far].some((gap) => {
      const p = getSidePoints(piece, t, gap)[face];
      return reading.isExterior(p.x, p.y);
    });
  const isMain = (piece, t, face) => {
    const p = getSidePoints(piece, t, near)[face];
    return reading.getComponent(p.x, p.y) === main;
  };
  // A hole this long in a run is filled (a wall butting against the facade
  // from the outside).
  const maxHole = maxPx + 4 * cellSize;

  const outer = [];
  for (const piece of pieces) {
    const length = getPieceLength(piece);
    const count = Math.max(
      2,
      Math.ceil(length / Math.max(cellSize, piece.thickness / 2))
    );
    const step = (piece.t1 - piece.t0) / count;
    const stepLength = length / count;
    // +1: exterior out of the reference line, -1: out of the other, 0: none.
    const signs = new Int8Array(count);
    for (let k = 0; k < count; k++) {
      const t = piece.t0 + (k + 0.5) * step;
      const onRef = isExterior(piece, t, "ref");
      const onOther = isExterior(piece, t, "other");
      if (onRef && !onOther && isMain(piece, t, "other")) signs[k] = 1;
      else if (onOther && !onRef && isMain(piece, t, "ref")) signs[k] = -1;
    }
    // Holes between two runs of the same sign.
    for (let k = 0; k < count; ) {
      if (signs[k] !== 0) {
        k += 1;
        continue;
      }
      let end = k;
      while (end < count && signs[end] === 0) end += 1;
      if (
        k > 0 &&
        end < count &&
        signs[k - 1] === signs[end] &&
        (end - k) * stepLength <= maxHole
      )
        signs.fill(signs[end], k, end);
      k = end;
    }
    const minLength = Math.max(piece.thickness * minLengthRatio, minPx);
    for (let k = 0; k < count; ) {
      const sign = signs[k];
      let end = k;
      while (end < count && signs[end] === sign) end += 1;
      if (sign !== 0 && (end - k) * stepLength >= minLength - 1e-6)
        outer.push({
          ...piece,
          t0: piece.t0 + k * step,
          t1: end === count ? piece.t1 : piece.t0 + end * step,
          flipFace: sign > 0,
        });
      k = end;
    }
  }
  return outer;
}

// Unit normal of the band at an end of a STRIP wall (see getWallEnds: `dir`
// points out of the wall).
function getBandNormal(end) {
  const way = end.endIndex === "LAST" ? 1 : -1;
  const so = (end.ann.stripOrientation ?? 1) < 0 ? -1 : 1;
  return { x: -end.dir.y * way * so, y: end.dir.x * way * so };
}

// Share of the samples of [p, q] with the exterior past the band (`width`
// along `normal`) and, for `path`, on the side of the path.
function readSegmentSides(reading, p, q, normal, width, cellSize) {
  const near = NEAR_CELLS * cellSize;
  const far = FAR_CELLS * cellSize;
  const count = Math.max(3, Math.ceil(dist(p, q) / (2 * cellSize)));
  let band = 0;
  let path = 0;
  for (let k = 0; k < count; k++) {
    const u = (k + 0.5) / count;
    const x = p.x + (q.x - p.x) * u;
    const y = p.y + (q.y - p.y) * u;
    const at = (o) => reading.isExterior(x + normal.x * o, y + normal.y * o);
    if (at(width + near) || at(width + far)) band += 1;
    if (at(-near)) path += 1;
  }
  return { count, band, path };
}

// Stage 1, for the callers keeping it between two runs (`prepared`).
export const prepareAutoOutline = (args) =>
  prepareAutoLines({ ...args, minLengthRatio: AUTO_OUTLINE_MIN_LENGTH_RATIO });

// 6. A band whose two ends meet (corner join of its own ends, or ends facing
// each other on one line) as a closed band. The band of a closed STRIP is
// read from the ring, not from the path direction: orientation 1 = out of
// the ring (geometry/utils/offsetPolygon).
function closeLoop(wall, meterByPx) {
  const { points } = wall;
  const n = points.length;
  if (wall.type !== "STRIP" || n < 4) return wall;
  const a = points[0];
  const b = points[n - 1];
  const reach = 1.5 * widthPx(wall, meterByPx) + 2;
  const da = { x: a.x - points[1].x, y: a.y - points[1].y };
  const db = { x: b.x - points[n - 2].x, y: b.y - points[n - 2].y };
  const la = Math.hypot(da.x, da.y);
  const lb = Math.hypot(db.x, db.y);
  if (la < 1e-9 || lb < 1e-9) return wall;
  const den = (da.x * db.y - da.y * db.x) / (la * lb);
  let ring;
  if (Math.abs(den) < 0.05) {
    // Ends facing each other on one line: the vertex between them goes.
    const off = Math.abs((b.x - a.x) * da.y - (b.y - a.y) * da.x) / la;
    if (dist(a, b) > reach || off > 1 || da.x * db.x + da.y * db.y > 0)
      return wall;
    ring = points.slice(1, n - 1);
  } else {
    const t =
      ((b.x - a.x) * db.y - (b.y - a.y) * db.x) / (da.x * db.y - da.y * db.x);
    const corner = { x: a.x + da.x * t, y: a.y + da.y * t };
    if (dist(corner, a) > reach || dist(corner, b) > reach) return wall;
    ring = [{ ...a, ...corner }, ...points.slice(1, n - 1)];
  }
  if (ring.length < 3) return wall;
  // Same sign as offsetPolygon: positive = the left normal points out.
  let area = 0;
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k];
    const q = ring[(k + 1) % ring.length];
    area += (q.x - p.x) * (q.y + p.y);
  }
  const so = (wall.stripOrientation ?? 1) < 0 ? -1 : 1;
  return {
    ...wall,
    points: ring,
    closeLine: true,
    stripOrientation: area > 0 ? so : -so,
  };
}

// main

export default function detectAutoOutline({
  segments,
  meterByPx,
  minThicknessCm = AUTO_LINE_DEFAULT_MIN_CM,
  maxThicknessCm = AUTO_LINE_DEFAULT_MAX_CM,
  maskAnnotations = [],
  rect = null,
  prepared = null,
}) {
  // 1. walls of the whole plan
  const stage =
    prepared ??
    prepareAutoOutline({ segments, meterByPx, minThicknessCm, maxThicknessCm });
  if (stage.reason) return { lines: [], reason: stage.reason };
  const { pieces, minPx, maxPx, arcTol, minLengthRatio } = stage;
  meterByPx = stage.meterByPx;
  const coverageCell = Math.max(4 * maxPx, 16);
  const bridgePx = BRIDGE_GAP_M / meterByPx;

  // 2. outside
  const solidWalls = joinWalls(
    createWalls(
      clipPieces(pieces, createCoverage(coverageCell), minPx, minLengthRatio),
      "POLYLINE"
    ),
    meterByPx,
    maxPx,
    { collinearOnly: true, bridge: { reach: bridgePx } }
  );
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const wall of solidWalls)
    for (const p of wall.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  const closeDistances = CLOSE_DISTANCES_M.map((m) => m / meterByPx);
  const maxClosePx = closeDistances[closeDistances.length - 1];
  const span = 2 * (1.5 * maxClosePx + maxPx);
  const cellSize = Math.max(
    minPx / 2,
    Math.sqrt(((maxX - minX + span) * (maxY - minY + span)) / MAX_CELLS)
  );
  const raster = createOutlineRaster({
    quads: getWallQuads(solidWalls, meterByPx, cellSize),
    cellSize,
    maxClosePx,
  });
  if (!raster) return { lines: [], reason: "NO_OUTLINE" };

  const candidates = pieces.filter((piece) =>
    isInRect(getAxisPoints(piece), rect)
  );
  // Main building of a reading: the largest component, among those carrying
  // a wall of the zone.
  const getMain = (reading) => {
    if (!rect) return reading.largestComponent;
    let main = 0;
    for (const piece of candidates)
      for (const p of getAxisPoints(piece)) {
        const label = reading.getComponent(p.x, p.y);
        if (
          label &&
          reading.getComponentArea(label) > reading.getComponentArea(main)
        )
          main = label;
      }
    return main;
  };
  const readings = closeDistances.map((closePx) => {
    const reading = raster.read(closePx);
    const main = getMain(reading);
    return { reading, main, area: reading.getComponentArea(main) };
  });
  const widest = readings[readings.length - 1];
  const { reading, main } =
    readings.find((r) => r.area >= CLOSE_AREA_RATIO * widest.area) ?? widest;
  if (!main) return { lines: [], reason: "NO_OUTLINE" };

  // 3. outer walls
  const outer = getOuterPieces(
    candidates,
    reading,
    main,
    cellSize,
    minPx,
    maxPx,
    minLengthRatio
  );
  if (outer.length === 0) return { lines: [], reason: "NO_OUTLINE" };

  // 4. mask and joining
  const coverage = createCoverage(coverageCell);
  addMaskAnnotations(coverage, maskAnnotations, meterByPx);
  const parts = clipPieces(outer, coverage, minPx, minLengthRatio);
  if (parts.length === 0) return { lines: [], reason: "MASKED" };

  const bridge = {
    reach: bridgePx,
    accept(a, b) {
      const sides = readSegmentSides(
        reading,
        a.point,
        b.point,
        getBandNormal(a),
        widthPx(a.ann, meterByPx),
        cellSize
      );
      return (
        sides.band >= BRIDGE_EXTERIOR_RATIO * sides.count &&
        sides.path <= (1 - BRIDGE_EXTERIOR_RATIO) * sides.count
      );
    },
  };
  // The main line of each end, stretched to the corner, stays inside.
  const staysInside = (end, corner) => {
    if (dist(end.point, corner) < 2 * cellSize) return true;
    const sides = readSegmentSides(
      reading,
      end.point,
      corner,
      getBandNormal(end),
      widthPx(end.ann, meterByPx),
      cellSize
    );
    return sides.path <= (1 - BRIDGE_EXTERIOR_RATIO) * sides.count;
  };
  const joinOptions = {
    bridge,
    farCorner: {
      reach: FAR_CORNER_REACH_RATIO * maxPx,
      accept: (a, b, corner) =>
        staysInside(a, corner) && staysInside(b, corner),
    },
  };
  let walls = joinWalls(
    createWalls(parts, "STRIP"),
    meterByPx,
    maxPx,
    joinOptions
  );

  // 5. main line on the inner face
  let flipped = false;
  walls = walls.map((wall) => {
    const so = (wall.stripOrientation ?? 1) < 0 ? -1 : 1;
    const width = widthPx(wall, meterByPx);
    let band = 0;
    let path = 0;
    for (let k = 0; k < wall.points.length - 1; k++) {
      const p = wall.points[k];
      const q = wall.points[k + 1];
      const len = dist(p, q);
      if (len < 1e-9) continue;
      const normal = {
        x: (-(q.y - p.y) / len) * so,
        y: ((q.x - p.x) / len) * so,
      };
      const sides = readSegmentSides(reading, p, q, normal, width, cellSize);
      band += (sides.band / sides.count) * len;
      path += (sides.path / sides.count) * len;
    }
    if (path <= band) return wall;
    const moved = flipStrip(wall, meterByPx);
    if (!moved) return wall;
    flipped = true;
    return moved;
  });
  if (flipped) walls = joinWalls(walls, meterByPx, maxPx, joinOptions);

  // 6. closing
  walls = walls.map((wall) => closeLoop(wall, meterByPx));

  const lines = wallsToLines(walls, "STRIP", meterByPx, arcTol);
  return { lines, reason: lines.length ? undefined : "NO_OUTLINE" };
}
