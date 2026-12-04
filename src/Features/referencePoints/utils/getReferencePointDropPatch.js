const AXES = ["x", "y", "z"];

function isVec(v) {
  return Boolean(v) && AXES.every((k) => Number.isFinite(v[k]));
}

// Outcome of a 2D drag & drop of a reference point mark on a base map.
// - `fromWorld` / `toWorld`: world positions, IN THE PLANE of the base map,
//   of the mark before the drag and of the drop spot.
// - `point`: the reference point ({x, y, z} world, `positionLocked`).
// - `baseMapPosition`: the base map's 3D `position`.
// Returns:
// - point free → { target: "REFERENCE_POINT", position }: the point is
//   translated by the drag (its distance to the plane is kept);
// - point locked → { target: "BASE_MAP", position }: the point does not
//   move, the BASE MAP is translated the other way, so that the spot of the
//   plan the mark was dropped on comes under the point.
// Null on a missing input or a zero move.
export default function getReferencePointDropPatch({
  point,
  fromWorld,
  toWorld,
  baseMapPosition,
}) {
  if (!isVec(point) || !isVec(fromWorld) || !isVec(toWorld)) return null;
  const delta = {
    x: toWorld.x - fromWorld.x,
    y: toWorld.y - fromWorld.y,
    z: toWorld.z - fromWorld.z,
  };
  if (Math.hypot(delta.x, delta.y, delta.z) < 1e-9) return null;

  if (point.positionLocked) {
    const p = baseMapPosition ?? {};
    return {
      target: "BASE_MAP",
      position: {
        x: (p.x ?? 0) - delta.x,
        y: (p.y ?? 0) - delta.y,
        z: (p.z ?? 0) - delta.z,
      },
    };
  }
  return {
    target: "REFERENCE_POINT",
    position: {
      x: point.x + delta.x,
      y: point.y + delta.y,
      z: point.z + delta.z,
    },
  };
}
