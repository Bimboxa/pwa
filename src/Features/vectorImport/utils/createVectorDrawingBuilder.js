import {
  MAX_VECTOR_OBJECTS,
  MAX_VECTOR_POINTS,
} from "./vectorDrawingLimits.js";

const DEFAULT_COLOR = "#202020";

// Accumulates the neutral drawing every importer produces:
// { objects, layers, skipped, warnings, curvedCount, bounds }.
// An object is { kind: "POLYLINE" | "POLYGON" | "TEXT", points, layer, color,
// … } in drawing coordinates.
export default function createVectorDrawingBuilder({ tooDetailedMessage }) {
  const layerMap = new Map();
  const objects = [];
  const skipped = {};
  const warnings = {};
  let pointCount = 0;
  let curvedCount = 0;

  const getLayer = (name) => {
    if (!layerMap.has(name))
      layerMap.set(name, {
        name,
        color: DEFAULT_COLOR,
        visible: true,
        count: 0,
      });
    return layerMap.get(name);
  };
  const skip = (reason) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };

  return {
    objects,
    skipped,
    getLayer,
    // Declares a layer up front (name, color, initial visibility).
    setLayer(layer) {
      layerMap.set(layer.name, { visible: true, count: 0, ...layer });
    },
    skip,
    warn(reason) {
      warnings[reason] = (warnings[reason] ?? 0) + 1;
    },
    countCurve() {
      curvedCount++;
    },
    // Returns false when the object is rejected (invalid coordinates).
    addObject(object) {
      const allPoints = [object.points, ...(object.holes ?? [])].flat();
      if (
        !allPoints.length ||
        allPoints.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
      ) {
        skip("Géométries invalides");
        return false;
      }
      pointCount += allPoints.length;
      if (
        objects.length >= MAX_VECTOR_OBJECTS ||
        pointCount > MAX_VECTOR_POINTS
      )
        throw new Error(tooDetailedMessage);
      objects.push(object);
      getLayer(object.layer).count++;
      return true;
    },
    getObjectsBounds() {
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const object of objects)
        for (const p of object.points) {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        }
      return { minX, minY, maxX, maxY };
    },
    build(extra = {}) {
      return {
        objects,
        layers: [...layerMap.values()],
        skipped,
        warnings,
        curvedCount,
        ...extra,
      };
    },
  };
}
