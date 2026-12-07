// Local frame ("repère local") of an annotation: an origin and the direction
// of its own X axis on the plan. A plugin asks for it on a template
// (`localFrame: true`) when its computation has a direction — e.g. the
// reinforcement axes of a calculation zone.
//
// Stored on the annotation:
//   localFrame: {
//     visible,          // drawn on the plan (off by default)
//     angle,            // degrees, counter-clockwise AS SEEN on the plan
//     origin: { x, y }  // normalized [0..1] in the base map image, or null:
//                       // the centre of the annotation's bounding box
//   }
//
// Pure, relative imports only: this file runs under node.

// (-180, 180], one decimal.
export function normalizeFrameAngle(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  let a = n % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return Math.round(a * 10) / 10 || 0;
}

export function getLocalFrame(annotation) {
  const raw = annotation?.localFrame ?? {};
  const origin =
    Number.isFinite(raw.origin?.x) && Number.isFinite(raw.origin?.y)
      ? { x: raw.origin.x, y: raw.origin.y }
      : null;
  return {
    visible: raw.visible === true,
    angle: normalizeFrameAngle(raw.angle),
    origin,
  };
}

// Centre of the bounding box of resolved (px) points, or null.
export function getPointsCenter(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points ?? []) {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return Number.isFinite(minX)
    ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
    : null;
}

// Origin of the frame in base map pixels. `annotation` is resolved (points
// in px, useAnnotationsV2); `imageSize` is the base map's.
export function getLocalFrameOriginPx(annotation, imageSize) {
  const { origin } = getLocalFrame(annotation);
  if (origin && imageSize?.width && imageSize?.height)
    return { x: origin.x * imageSize.width, y: origin.y * imageSize.height };
  return getPointsCenter(annotation?.points);
}

// Unit vectors of the frame's axes in SCREEN space (y down).
export function getLocalFrameAxes(angle) {
  const a = (normalizeFrameAngle(angle) * Math.PI) / 180;
  return {
    x: { x: Math.cos(a), y: -Math.sin(a) },
    y: { x: -Math.sin(a), y: -Math.cos(a) },
  };
}

// Angle of the X axis pointing from `origin` to `point` (screen space).
export function getFrameAngleFromPoints(origin, point, { step = 0 } = {}) {
  const deg =
    (Math.atan2(-(point.y - origin.y), point.x - origin.x) * 180) / Math.PI;
  return normalizeFrameAngle(step > 0 ? Math.round(deg / step) * step : deg);
}
