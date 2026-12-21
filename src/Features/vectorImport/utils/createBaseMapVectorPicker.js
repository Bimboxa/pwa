import { getNearestVectorSegment } from "./getVectorBrushItems.js";
import { getPackObject } from "./vectorPack.js";
import {
  getNearestPackSegments,
  getPackSegmentsInRect,
  getPackVerticesNearLine,
  pickPackEnclosingShape,
  pickPackPolygon,
  pickPackVertex,
  pickPackSegment,
} from "./vectorPackIndex.js";
import { getBaseMapVectorId } from "./vectorImportSource.js";

// Pointer queries on the vectors of one base map, in the frame of the 2D
// editor (pixels of the reference image of the base map):
//   - pick: the vector under the cursor — what the brush turns into
//     annotations;
//   - pickVertex: the vertex of a vector near the cursor — what a drawing
//     snaps onto;
//   - getVerticesNearLine: the vertices along a line — what a drawing aligns
//     onto (axis snap of the crosshair);
//   - getDetectionAnnotations: the segments around the cursor, as thin
//     two-point lines — what the hover detection (S) closes zones with;
//   - getSegments: the segments of a zone, or all of them — what « Ligne
//     auto » reads the walls from.
//
// `getIndex` is called on the first query only (the spatial index is built
// lazily); `hiddenLayers` is the set of the hidden layer indexes of the pack.
export default function createBaseMapVectorPicker({
  pack,
  getIndex,
  hiddenLayers,
  baseMap,
  imageSize,
}) {
  // editor pixels → pack pixels (1 unless the reference size changed)
  const scaleX = imageSize?.width > 0 ? pack.size.width / imageSize.width : 1;
  const scaleY =
    imageSize?.height > 0 ? pack.size.height / imageSize.height : 1;
  const size = {
    width: pack.size.width / scaleX,
    height: pack.size.height / scaleY,
  };
  const toPack = (point) => ({ x: point.x * scaleX, y: point.y * scaleY });
  const toEditorRing = (ring) =>
    ring.map((p) => ({ id: p.id, x: p.x / scaleX, y: p.y / scaleY }));

  // Vector in the shape the brush reads (getVectorBrushItems): resolved
  // points in editor pixels, plus what the creation service needs.
  const getVector = (objectIndex) => {
    const object = getPackObject(pack, objectIndex);
    return {
      ...object,
      id: getBaseMapVectorId(baseMap.id, objectIndex),
      points: toEditorRing(object.points),
      cuts: object.cuts.map((cut) => ({ points: toEditorRing(cut.points) })),
      baseMapId: baseMap.id,
      projectId: baseMap.projectId,
      imageSize: size,
    };
  };

  return {
    // { vector, clicked: { ringIndex, segmentIndex } } or null. A line within
    // `radius` wins over the filled surface the cursor is in.
    // `preferSurface` (brush painting surfaces): the smallest closed shape
    // around the cursor — filled surface or closed line — wins over the
    // lines, so the hatching of a zone does not hide the zone.
    pick(point, radius, { preferSurface = false } = {}) {
      const index = getIndex();
      const p = toPack(point);
      if (preferSurface) {
        const shapeIndex = pickPackEnclosingShape(index, p, hiddenLayers);
        if (shapeIndex >= 0) {
          const vector = getVector(shapeIndex);
          return { vector, clicked: getNearestVectorSegment(vector, point) };
        }
      }
      const segment = pickPackSegment(index, p, radius * scaleX, hiddenLayers);
      if (segment)
        return {
          vector: getVector(segment.objectIndex),
          clicked: {
            ringIndex: segment.ringIndex,
            segmentIndex: segment.segmentIndex,
          },
        };
      const objectIndex = pickPackPolygon(index, p, hiddenLayers);
      if (objectIndex < 0) return null;
      const vector = getVector(objectIndex);
      return { vector, clicked: getNearestVectorSegment(vector, point) };
    },

    // { x, y, distance } of the vertex nearest to `point` within `radius`,
    // or null.
    pickVertex(point, radius) {
      const vertex = pickPackVertex(
        getIndex(),
        toPack(point),
        radius * scaleX,
        hiddenLayers
      );
      return (
        vertex && {
          x: vertex.x / scaleX,
          y: vertex.y / scaleY,
          distance: vertex.distance / scaleX,
        }
      );
    },

    // [{ x, y }] of the vertices within `halfWidth` of the segment a → b.
    getVerticesNearLine(a, b, halfWidth) {
      const coords = getPackVerticesNearLine(
        getIndex(),
        toPack(a),
        toPack(b),
        halfWidth * Math.max(scaleX, scaleY),
        hiddenLayers
      );
      const vertices = [];
      for (let i = 0; i < coords.length; i += 2)
        vertices.push({ x: coords[i] / scaleX, y: coords[i + 1] / scaleY });
      return vertices;
    },

    // The `count` segments nearest to `point` (roughly: nearest cells
    // first), each one as an independent thin line.
    getDetectionAnnotations(point, count) {
      const segments = getNearestPackSegments(
        getIndex(),
        toPack(point),
        count,
        hiddenLayers
      );
      const lines = [];
      for (let i = 0; i < segments.length; i += 4)
        lines.push({
          type: "POLYLINE",
          strokeWidth: 0,
          points: [
            { x: segments[i] / scaleX, y: segments[i + 1] / scaleY },
            { x: segments[i + 2] / scaleX, y: segments[i + 3] / scaleY },
          ],
        });
      return lines;
    },

    // Flat array [ax, ay, bx, by, …] of the segments around `rect`
    // ({ x, y, width, height }) — a superset of those crossing it — or of
    // every segment without `rect`.
    getSegments(rect = null) {
      const segments = getPackSegmentsInRect(
        getIndex(),
        rect && {
          x: rect.x * scaleX,
          y: rect.y * scaleY,
          width: rect.width * scaleX,
          height: rect.height * scaleY,
        },
        hiddenLayers
      );
      if (scaleX !== 1 || scaleY !== 1)
        for (let i = 0; i < segments.length; i += 2) {
          segments[i] /= scaleX;
          segments[i + 1] /= scaleY;
        }
      return segments;
    },
  };
}
