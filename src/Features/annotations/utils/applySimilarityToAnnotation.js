import applyAffineToMesh3d from "../../annotationMesh3d/utils/applyAffineToMesh3d.js";
import { applyAffineToMesh3dSource } from "../../annotationMesh3d/utils/mesh3dSource.js";
import applyAffineToSurfaceCuts from "../../threedFaceCut/utils/applyAffineToSurfaceCuts.js";
import {
  applySimilarityPx,
  applySimilarityToVectorPx,
  normalizeDeg,
  similarityToPixelAffine,
} from "../../baseMaps/utils/getBaseMapMergeTransform.js";

import scaleAnnotationPxFields from "./scaleAnnotationPxFields.js";

// Re-expresses the INLINE geometry of a stored annotation row (normalized
// coordinates, see docs/annotations/POINTS_STORAGE.md) from the reference
// frame of a base map into the frame of another one, through a similarity
// (translation + rotation + uniform scale, in pixels — the contract of
// getBaseMapMergeTransform). The db.points rows are mapped by the caller with
// `mapNormalizedPoint`; this handles everything else carried by the row.
//
// ctx:
//   similarity   { x, y, rotation, scale }  source px -> target px
//   sourceSize   { width, height }  reference size of the source base map
//   targetSize   { width, height }  reference size of the target base map
//   pointIdMap   { [oldPointId]: newPointId }  forked shared points (optional)
//   fontRatio    multiplier of the page-relative text sizes (optional)
//
// Angle conventions:
//   - `rotation`, `arrowAngle`: degrees, clockwise on screen  -> + rotation
//   - `directionDeg`, revolution angles: base-map-local metre frame, y up,
//     counter-clockwise                                       -> - rotation
//
// Pure: node-testable. Returns a new row (the input is not mutated).

const isPt = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);

// Line arrays whose refs use the `pointId` key.
const POINT_ID_LINE_KEYS = [
  "guideLines",
  "isoHeightLines",
  "profileLines",
  "layoutLines",
  "heightCuts",
  "heightCutFaces",
  "innerLineFaces",
  "innerLines",
];

// Vectors in base-map-local metres (x right, y UP).
const LOCAL_METER_VECTOR_KEYS = ["coteLabelOffset", "offset3d"];

const CLOCKWISE_ANGLE_KEYS = ["rotation", "arrowAngle"];
const LOCAL_FRAME_ANGLE_KEYS = [
  "directionDeg",
  "revolutionAngleStartDeg",
  "revolutionAngleEndDeg",
];

export function mapNormalizedPoint(p, { similarity, sourceSize, targetSize }) {
  const mapped = applySimilarityPx(similarity, {
    x: p.x * sourceSize.width,
    y: p.y * sourceSize.height,
  });
  return {
    x: mapped.x / targetSize.width,
    y: mapped.y / targetSize.height,
  };
}

// A direction in the local metre frame (y up) turned like the image (which
// turns clockwise in the y-down pixel frame). Lengths are kept: metres.
function rotateLocalMeterVector(v, rotationDeg) {
  const turned = applySimilarityToVectorPx(
    { rotation: rotationDeg, scale: 1 },
    { x: v.x || 0, y: -(v.y || 0) }
  );
  return { ...v, x: turned.x, y: -turned.y };
}

function remapRefs(refs, key, pointIdMap) {
  if (!Array.isArray(refs)) return refs;
  return refs.map((ref) =>
    ref && pointIdMap[ref[key]] ? { ...ref, [key]: pointIdMap[ref[key]] } : ref
  );
}

function remapSegmentKey(key, pointIdMap) {
  const [base, suffix] = String(key).split("#");
  const ids = base.split("|").map((id) => pointIdMap[id] ?? id);
  return suffix ? `${ids.join("|")}#${suffix}` : ids.join("|");
}

export default function applySimilarityToAnnotation(annotation, ctx) {
  if (!annotation || !ctx?.similarity) return annotation;
  const { similarity, sourceSize, targetSize, fontRatio = 1 } = ctx;
  const pointIdMap = ctx.pointIdMap ?? {};
  const hasFork = Object.keys(pointIdMap).length > 0;
  const rotation = Number(similarity.rotation) || 0;
  const scale = Number(similarity.scale) || 1;
  const affine = similarityToPixelAffine(similarity);

  const N = (p) => mapNormalizedPoint(p, ctx);
  const mapInline = (arr) =>
    Array.isArray(arr)
      ? arr.map((p) => (isPt(p) ? { ...p, ...N(p) } : p))
      : arr;

  const next = structuredClone(annotation);

  // --- forked shared points ---
  if (hasFork) {
    if (next.point?.id && pointIdMap[next.point.id]) {
      next.point = { ...next.point, id: pointIdMap[next.point.id] };
    }
    next.points = remapRefs(next.points, "id", pointIdMap);
    next.innerPoints = remapRefs(next.innerPoints, "id", pointIdMap);
    if (Array.isArray(next.cuts)) {
      next.cuts = next.cuts.map((cut) =>
        cut ? { ...cut, points: remapRefs(cut.points, "id", pointIdMap) } : cut
      );
    }
    for (const key of POINT_ID_LINE_KEYS) {
      if (!Array.isArray(next[key])) continue;
      next[key] = next[key].map((line) =>
        line
          ? { ...line, points: remapRefs(line.points, "pointId", pointIdMap) }
          : line
      );
    }
    // id-keyed segment flags
    for (const [key, value] of Object.entries(next)) {
      if (!key.endsWith("SegmentPointIds") || !Array.isArray(value)) continue;
      next[key] = value.map((entry) =>
        Array.isArray(entry)
          ? entry.map((id) => pointIdMap[id] ?? id)
          : typeof entry === "string"
            ? remapSegmentKey(entry, pointIdMap)
            : entry
      );
    }
  }

  // --- legacy inline normalized geometry (no db.points row) ---
  if (Array.isArray(next.points)) next.points = mapInline(next.points);
  if (Array.isArray(next.innerPoints)) {
    next.innerPoints = mapInline(next.innerPoints);
  }
  if (Array.isArray(next.cuts)) {
    next.cuts = next.cuts.map((cut) =>
      Array.isArray(cut?.points)
        ? { ...cut, points: mapInline(cut.points) }
        : cut
    );
  }
  if (isPt(next.point)) next.point = { ...next.point, ...N(next.point) };
  if (Number.isFinite(next.x) && Number.isFinite(next.y)) {
    const p = N({ x: next.x, y: next.y });
    next.x = p.x;
    next.y = p.y;
  }

  // --- normalized inline points ---
  for (const key of [
    "labelPoint",
    "targetPoint",
    "elbowPoint",
    "rotationCenter",
  ]) {
    if (isPt(next[key])) next[key] = { ...next[key], ...N(next[key]) };
  }

  // --- bbox: axis-aligned in storage, turned by `rotation` about its centre
  if (next.bbox && isPt(next.bbox)) {
    const width = Number(next.bbox.width) || 0;
    const height = Number(next.bbox.height) || 0;
    const center = N({
      x: next.bbox.x + width / 2,
      y: next.bbox.y + height / 2,
    });
    const nextWidth = (width * sourceSize.width * scale) / targetSize.width;
    const nextHeight = (height * sourceSize.height * scale) / targetSize.height;
    next.bbox = {
      ...next.bbox,
      x: center.x - nextWidth / 2,
      y: center.y - nextHeight / 2,
      ...(Number.isFinite(next.bbox.width) ? { width: nextWidth } : {}),
      ...(Number.isFinite(next.bbox.height) ? { height: nextHeight } : {}),
    };
    if (rotation && !Number.isFinite(next.rotation)) next.rotation = 0;
  }

  // --- angles ---
  if (rotation) {
    for (const key of CLOCKWISE_ANGLE_KEYS) {
      if (Number.isFinite(next[key])) {
        next[key] = normalizeDeg(next[key] + rotation);
      }
    }
    for (const key of LOCAL_FRAME_ANGLE_KEYS) {
      if (Number.isFinite(next[key])) next[key] = next[key] - rotation;
    }
    for (const key of LOCAL_METER_VECTOR_KEYS) {
      if (next[key] && typeof next[key] === "object") {
        next[key] = rotateLocalMeterVector(next[key], rotation);
      }
    }
  }

  // --- ruler value-card offsets: keyed by point ids, local metre vectors ---
  if (next.rulerLabelOffsets && typeof next.rulerLabelOffsets === "object") {
    const offsets = {};
    for (const [key, v] of Object.entries(next.rulerLabelOffsets)) {
      const nextKey = hasFork ? remapSegmentKey(key, pointIdMap) : key;
      offsets[nextKey] =
        rotation && v && typeof v === "object"
          ? rotateLocalMeterVector(v, rotation)
          : v;
    }
    next.rulerLabelOffsets = offsets;
  }

  // --- stored meshes: [nx, ny, zMeters] ---
  if (Array.isArray(next.mesh3d?.vertices)) {
    next.mesh3d = applyAffineToMesh3d(
      next.mesh3d,
      affine,
      sourceSize,
      targetSize
    );
  }
  if (next.mesh3dSource) {
    next.mesh3dSource = applyAffineToMesh3dSource(
      next.mesh3dSource,
      affine,
      sourceSize,
      targetSize
    );
  }
  if (Array.isArray(next.surfaceCuts) && next.surfaceCuts.length) {
    next.surfaceCuts = applyAffineToSurfaceCuts(
      next.surfaceCuts,
      affine,
      sourceSize,
      { targetImageSize: targetSize }
    );
  }

  // --- POLYGON mesh lines (normalized); POLYLINE ones are {u, z} ---
  const mapMeshLines = (lines) =>
    Array.isArray(lines)
      ? lines.map((line) => ({
          ...line,
          p1: isPt(line?.p1) ? { ...line.p1, ...N(line.p1) } : line?.p1,
          p2: isPt(line?.p2) ? { ...line.p2, ...N(line.p2) } : line?.p2,
        }))
      : lines;
  if (next.type === "POLYGON") {
    if (Array.isArray(next.meshLines)) {
      next.meshLines = mapMeshLines(next.meshLines);
    }
    if (
      next.meshLinesBySegment &&
      typeof next.meshLinesBySegment === "object"
    ) {
      const out = {};
      for (const [segment, lines] of Object.entries(next.meshLinesBySegment)) {
        const nextSegment = hasFork
          ? remapSegmentKey(segment, pointIdMap)
          : segment;
        out[nextSegment] = mapMeshLines(lines);
      }
      next.meshLinesBySegment = out;
    }
  }

  // --- pixel-unit fields ---
  if (next.labelDelta && typeof next.labelDelta === "object") {
    const labelDelta = {};
    for (const [key, v] of Object.entries(next.labelDelta)) {
      labelDelta[key] = isPt(v)
        ? { ...v, ...applySimilarityToVectorPx(similarity, v) }
        : v;
    }
    next.labelDelta = labelDelta;
  }
  scaleAnnotationPxFields(next, scale);

  // --- page-relative text size ---
  if (
    fontRatio !== 1 &&
    next.fontSize !== "" &&
    Number.isFinite(Number(next.fontSize)) &&
    next.fontSize != null
  ) {
    next.fontSize = Number(next.fontSize) * fontRatio;
  }

  return next;
}
