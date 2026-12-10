import getStripOutwardOrientation from "Features/geometry/utils/getStripOutwardOrientation";
import getTerminationAngleByPointId, {
  DEFAULT_TERMINATION_ANGLE,
} from "Features/geometry/utils/getTerminationAngleByPointId";

import getAnnotationBandConfig from "./getAnnotationBandConfig";
import { isTerminationPoint } from "./getAnnotationTerminationConfig";

// Read-time resolution of the support symbols, on RESOLVED annotations (pixel
// points, template props merged). Nothing here is stored:
// - STRIP with `band.outward`: `stripOrientation` is replaced by the side away
//   from the surface (POLYGON / RECTANGLE of the same base map) the band runs
//   along, so every consumer (ribbon, pattern, quantities, exports) sees the
//   same side. Unsettled → the stored value is kept;
// - POINT drawn as a "Terminaison": `terminationAngle` (radians), from the
//   line sharing its point id.
//
// Rows that need nothing are returned as-is (same identity). Pure.

function getSurfaceLoop(annotation) {
  if (annotation?.type === "POLYGON") return annotation.points;
  if (annotation?.type === "RECTANGLE" && annotation.bbox) {
    const { x, y, width, height } = annotation.bbox;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const angle = ((Number(annotation.rotation) || 0) * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return [
      [-width / 2, -height / 2],
      [width / 2, -height / 2],
      [width / 2, height / 2],
      [-width / 2, height / 2],
    ].map(([dx, dy]) => ({
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos,
    }));
  }
  return null;
}

function isOutwardStrip(annotation) {
  return (
    annotation?.type === "STRIP" && getAnnotationBandConfig(annotation).outward
  );
}

export default function resolveSupportSymbols(annotations) {
  if (!annotations?.length) return annotations;
  const needsOutward = annotations.some(isOutwardStrip);
  const needsTermination = annotations.some(isTerminationPoint);
  if (!needsOutward && !needsTermination) return annotations;

  // Per base map: points of two base maps do not share a space.
  const rowsByBaseMapId = new Map();
  annotations.forEach((annotation) => {
    const key = annotation?.baseMapId ?? null;
    if (!rowsByBaseMapId.has(key)) rowsByBaseMapId.set(key, []);
    rowsByBaseMapId.get(key).push(annotation);
  });

  const surfacesByBaseMapId = new Map();
  const anglesByBaseMapId = new Map();

  function getSurfaces(key) {
    if (!surfacesByBaseMapId.has(key)) {
      surfacesByBaseMapId.set(
        key,
        rowsByBaseMapId
          .get(key)
          .map(getSurfaceLoop)
          .filter((loop) => loop?.length >= 3)
      );
    }
    return surfacesByBaseMapId.get(key);
  }

  function getAngles(key) {
    if (!anglesByBaseMapId.has(key)) {
      anglesByBaseMapId.set(
        key,
        getTerminationAngleByPointId(rowsByBaseMapId.get(key))
      );
    }
    return anglesByBaseMapId.get(key);
  }

  return annotations.map((annotation) => {
    const key = annotation?.baseMapId ?? null;
    if (needsOutward && isOutwardStrip(annotation)) {
      const orientation = getStripOutwardOrientation(
        annotation,
        getSurfaces(key)
      );
      if (
        orientation === null ||
        orientation === (annotation.stripOrientation ?? 1)
      ) {
        return annotation;
      }
      return { ...annotation, stripOrientation: orientation };
    }
    if (needsTermination && isTerminationPoint(annotation)) {
      const terminationAngle =
        getAngles(key).get(annotation.point?.id) ?? DEFAULT_TERMINATION_ANGLE;
      return { ...annotation, terminationAngle };
    }
    return annotation;
  });
}
