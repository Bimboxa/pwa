import getAnnotationHeightAtPoint from "Features/annotations/utils/getAnnotationHeightAtPoint";

import { isPointInLevelPlane } from "./computeWallsLevelFit";

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const heightOf = (annotation, point, meterByPx) => {
  const heights = getAnnotationHeightAtPoint({ annotation, point, meterByPx });
  return heights ? (heights.top ?? heights.bottom) : null;
};

// Height (m, above the base map plane) of a RESOLVED level plane under a
// point (px).
//
// A plane split by inner lines (a ridge, a valley: `innerLineZones`) is a
// FACETED surface: each zone is its own plane, through the heights of its
// corners (+ its block delta, « Décaissé »). The point is sampled on the zone
// it lies in (on a corner: the height of that corner) — one least-squares plane over the whole outline would flatten
// the ridge. A plane with a guide line (ramp) or without zones is sampled as
// any sloped surface (getAnnotationHeightAtPoint).
export default function getLevelPlaneZAtPoint({
  plane,
  point,
  meterByPx,
  tolerancePx = 0,
}) {
  if (!plane) return null;

  const hasRamp = (plane.guideLines ?? []).some(
    (g) => g?.points?.length >= 2 && g?.slopePct && !g?.isStairs
  );
  const zones = hasRamp ? [] : (plane.innerLineZones ?? []);

  if (zones.length > 1) {
    const pointsById = new Map();
    for (const p of [...(plane.innerPoints ?? []), ...(plane.points ?? [])]) {
      if (p?.id) pointsById.set(p.id, p);
    }
    for (const zone of zones) {
      const inZone = isPointInLevelPlane(
        point,
        { outer: zone?.points, holes: zone?.holes },
        tolerancePx
      );
      if (!inZone) continue;
      const corners = [...(zone.cornerIds ?? []), ...(zone.interiorIds ?? [])]
        .map((id) => pointsById.get(id))
        .filter(Boolean);
      if (corners.length < 3) continue;
      // On a corner of the zone: its own height, exactly (the corners of a
      // zone are not always coplanar — the fitted plane would be off by a few
      // millimetres there).
      const corner = corners.find(
        (c) => Math.hypot(c.x - point.x, c.y - point.y) <= tolerancePx
      );
      const z = corner
        ? num(plane.offsetZ) +
          num(plane.height) +
          num(corner.offsetBottom) +
          num(corner.offsetTop)
        : heightOf(
            { ...plane, points: corners, guideLines: [] },
            point,
            meterByPx
          );
      if (Number.isFinite(z)) return z + num(zone.delta);
    }
  }

  return heightOf(plane, point, meterByPx);
}
