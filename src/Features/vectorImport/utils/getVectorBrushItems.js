// What the « Pinceau » armed in the 2D editor creates from one imported
// vector of a base map (see services/createAnnotationsFromBaseMapVectorService):
// the geometry sets to turn into annotations of the armed template, or why
// the vector is refused. Same options as the brush of the 3D editor:
//
//   - part type (« Partie peinte »): "FACE" → the surface of a FILLED vector
//     (contour + holes) or the surface enclosed by a CLOSED line (outline of
//     a room, of a hatched zone); "EDGE" → lines along its edges. An open
//     line has no face: it is always read as edges, whatever the part type;
//   - edge scope (« Arêtes peintes », meshPaint/constants/edgeScopeModes):
//     SEGMENT → the clicked segment, CONTINUOUS → the whole ring it belongs
//     to (contour, hole, or the whole line), ANNOTATION → every ring.
//
// Each item carries a `key` naming the part of the vector it covers ("FACE",
// "RING:<ring>", "SEG:<ring>:<segment>"): the service refuses to create the
// same part twice with the same template.
//
// Pure (node-tested), no imports: works on the points of a vector of the
// pack ({ id, x, y }); only getNearestVectorSegment reads coordinates.

export const VECTOR_BRUSH_REFUSAL = Object.freeze({
  NOT_A_SHAPE: "NOT_A_SHAPE", // text or any vector without a path
  INCOMPATIBLE: "INCOMPATIBLE", // template the brush does not serve
  ALREADY_CREATED: "ALREADY_CREATED", // same part, same template
});

export const VECTOR_BRUSH_REFUSAL_LABELS = Object.freeze({
  NOT_A_SHAPE: "Ce vecteur n'est ni une ligne ni une surface",
  INCOMPATIBLE: "Gabarit incompatible avec ce vecteur",
  ALREADY_CREATED: "Cette partie du vecteur porte déjà ce gabarit",
});

const PART_FACE = "FACE";
const SCOPE_SEGMENT = "SEGMENT";
const SCOPE_ANNOTATION = "ANNOTATION";

// A path that comes back to its first point. The vector pack already stores
// such a path closed, without the repeated point (utils/vectorPack.js).
function getLineRing(vector) {
  const points = vector.points ?? [];
  const last = points[points.length - 1];
  const returnsToStart =
    points.length > 3 && points[0]?.id && points[0].id === last?.id;
  const ring = returnsToStart ? points.slice(0, -1) : points;
  return {
    points: ring,
    closed: ring.length >= 3 && Boolean(vector.closeLine || returnsToStart),
  };
}

// Rings of a vector, in a stable order: [{ points, closed }] — the contour
// then the holes of a filled vector, the single path of a line.
export function getVectorRings(vector) {
  if (vector?.type === "POLYGON") {
    return [vector.points ?? [], ...(vector.cuts ?? []).map((c) => c?.points)]
      .filter((ring) => ring?.length >= 3)
      .map((points) => ({ points, closed: true }));
  }
  if (vector?.type === "POLYLINE") {
    const ring = getLineRing(vector);
    return ring.points.length >= 2 ? [ring] : [];
  }
  return [];
}

function getSegmentCount(ring) {
  return ring.closed ? ring.points.length : ring.points.length - 1;
}

// Segment of the vector nearest to `point` — both in the same frame (the
// editor's resolved pixels): { ringIndex, segmentIndex }, null without rings.
export function getNearestVectorSegment(vector, point) {
  let best = null;
  getVectorRings(vector).forEach((ring, ringIndex) => {
    for (let i = 0; i < getSegmentCount(ring); i++) {
      const a = ring.points[i];
      const b = ring.points[(i + 1) % ring.points.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length2 = dx * dx + dy * dy;
      const t = length2
        ? Math.max(
            0,
            Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2)
          )
        : 0;
      const distance = Math.hypot(
        point.x - (a.x + t * dx),
        point.y - (a.y + t * dy)
      );
      if (!best || distance < best.distance)
        best = { ringIndex, segmentIndex: i, distance };
    }
  });
  return best && { ringIndex: best.ringIndex, segmentIndex: best.segmentIndex };
}

/**
 * @param {object} args
 * @param {object} args.vector - the vector (type, points, cuts, closeLine)
 * @param {string} args.partType - "FACE" | "EDGE" (brush part type)
 * @param {string} [args.edgeScopeMode] - SEGMENT | CONTINUOUS | ANNOTATION
 * @param {{ringIndex: number, segmentIndex: number}} [args.clicked] - the
 *   clicked segment (getNearestVectorSegment); without it the first ring
 * @returns {{ items?: Array<{key: string, isFace: boolean, points: Array,
 *   cuts: Array, closeLine: boolean}>, refusal?: string }}
 */
export default function getVectorBrushItems({
  vector,
  partType,
  edgeScopeMode,
  clicked,
}) {
  const rings = getVectorRings(vector);
  if (!rings.length) return { refusal: VECTOR_BRUSH_REFUSAL.NOT_A_SHAPE };
  if (!partType) return { refusal: VECTOR_BRUSH_REFUSAL.INCOMPATIBLE };

  // A filled vector has a face, and so does a closed line.
  if (
    partType === PART_FACE &&
    (vector.type === "POLYGON" || rings[0].closed)
  ) {
    return {
      items: [
        {
          key: "FACE",
          isFace: true,
          points: rings[0].points,
          cuts: rings.slice(1).map((ring) => ({ points: ring.points })),
          closeLine: true,
        },
      ],
    };
  }

  const ringItem = (ring, ringIndex) => ({
    key: `RING:${ringIndex}`,
    isFace: false,
    points: ring.points,
    cuts: [],
    closeLine: ring.closed,
  });
  if (edgeScopeMode === SCOPE_ANNOTATION) return { items: rings.map(ringItem) };

  const ringIndex = rings[clicked?.ringIndex] ? clicked.ringIndex : 0;
  const ring = rings[ringIndex];
  const segmentIndex = clicked?.segmentIndex;
  if (
    edgeScopeMode === SCOPE_SEGMENT &&
    Number.isInteger(segmentIndex) &&
    segmentIndex >= 0 &&
    segmentIndex < getSegmentCount(ring) &&
    getSegmentCount(ring) > 1
  ) {
    return {
      items: [
        {
          key: `SEG:${ringIndex}:${segmentIndex}`,
          isFace: false,
          points: [
            ring.points[segmentIndex],
            ring.points[(segmentIndex + 1) % ring.points.length],
          ],
          cuts: [],
          closeLine: false,
        },
      ],
    };
  }
  return { items: [ringItem(ring, ringIndex)] };
}
