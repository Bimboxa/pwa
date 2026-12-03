import polygonClipping from "polygon-clipping";

// Layout of rectangular plates over a PLANAR surface: a grid of lx × ly
// cells, anchored on a corner of one plate, clipped to the surface (contour
// and holes). No deformation on a plane: a plate is its cell, cut where it
// crosses the border of the surface or a hole.
//
// polygons: [[contour, ...holes]] — rings of [x, y] in an orthonormal frame
//   of the plane (meters), not closed (first point not repeated);
// anchor: [x, y] of the chosen corner of the anchor plate;
// corner: 0..3, same convention as SURFACE_LAYOUT_CORNERS with x along lx and
//   y along ly (0: low x / low y, 1: high x / low y, 2: high x / high y,
//   3: low x / high y).
//
// Returns {
//   planar: true, plates, count, cutCount, lx, ly, tooMany,
//   overlap: false, stretchMin: 0, stretchMax: 0, overlapMax: 0,
// } — plate: { row, col, x0, y0, x1, y1, pieces, area, isCut, isAnchor },
// pieces: [[contour, ...holes]] (rings not closed) — a cell split by a notch
// of the surface has several.
//
// Pure, node-testable.

// Pieces smaller than this (m²) are dropped: clipping slivers.
const MIN_PIECE_AREA_M2 = 1e-6;
const AREA_EPS_M2 = 1e-6;

const ringArea = (ring) => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    sum += ax * by - bx * ay;
  }
  return sum / 2;
};

const openRing = (ring) => {
  const last = ring[ring.length - 1];
  const first = ring[0];
  return ring.length > 1 && last[0] === first[0] && last[1] === first[1]
    ? ring.slice(0, -1)
    : ring;
};

const closeRing = (ring) => [...ring, ring[0]];

export function getPolygonArea(polygon) {
  const [contour, ...holes] = polygon;
  return (
    Math.abs(ringArea(contour)) -
    holes.reduce((sum, hole) => sum + Math.abs(ringArea(hole)), 0)
  );
}

export default function computePlanarLayout({
  polygons,
  lx,
  ly,
  anchor,
  corner = 0,
  maxPlates = Infinity,
}) {
  if (!polygons?.length || !(lx > 0) || !(ly > 0) || !anchor) return null;

  const surface = polygons
    .filter((polygon) => polygon?.[0]?.length >= 3)
    .map((polygon) => polygon.map(closeRing));
  if (!surface.length) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const polygon of surface) {
    for (const [x, y] of polygon[0]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  // Low corner of the anchor plate.
  const highX = corner === 1 || corner === 2;
  const highY = corner >= 2;
  const originX = anchor[0] - (highX ? lx : 0);
  const originY = anchor[1] - (highY ? ly : 0);

  const EPS = 1e-9;
  const colMin = Math.floor((minX - originX) / lx + EPS);
  const colMax = Math.ceil((maxX - originX) / lx - EPS) - 1;
  const rowMin = Math.floor((minY - originY) / ly + EPS);
  const rowMax = Math.ceil((maxY - originY) / ly - EPS) - 1;

  const base = {
    planar: true,
    lx,
    ly,
    overlap: false,
    stretchMin: 0,
    stretchMax: 0,
    overlapMax: 0,
  };
  const cells = (colMax - colMin + 1) * (rowMax - rowMin + 1);
  // A bbox this much larger than the cap cannot fit under it.
  if (cells > maxPlates * 8) {
    return { ...base, plates: [], count: 0, cutCount: 0, tooMany: true };
  }

  const cellArea = lx * ly;
  const plates = [];
  for (let row = rowMin; row <= rowMax; row++) {
    for (let col = colMin; col <= colMax; col++) {
      const x0 = originX + col * lx;
      const y0 = originY + row * ly;
      const x1 = x0 + lx;
      const y1 = y0 + ly;
      const cell = [
        [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
          [x0, y0],
        ],
      ];
      let clipped;
      try {
        clipped = polygonClipping.intersection(cell, ...surface);
      } catch {
        continue;
      }
      const pieces = [];
      let area = 0;
      for (const polygon of clipped) {
        const piece = polygon.map(openRing).filter((ring) => ring.length >= 3);
        if (!piece.length) continue;
        const pieceArea = getPolygonArea(piece);
        if (pieceArea < MIN_PIECE_AREA_M2) continue;
        pieces.push(piece);
        area += pieceArea;
      }
      if (!pieces.length) continue;
      plates.push({
        row,
        col,
        x0,
        y0,
        x1,
        y1,
        pieces,
        area,
        isCut: area < cellArea - AREA_EPS_M2,
        isAnchor: row === 0 && col === 0,
      });
      if (plates.length > maxPlates) {
        return { ...base, plates: [], count: 0, cutCount: 0, tooMany: true };
      }
    }
  }

  return {
    ...base,
    plates,
    count: plates.length,
    cutCount: plates.filter((plate) => plate.isCut).length,
    tooMany: false,
  };
}
