// « Orienter vers l'extérieur » of a band painted on a SEGMENT of its host:
// the stripOrientation sign (+1 / -1) that puts the band on the side AWAY
// from the material of the host — outside the contour, inside an opening.
// Same sign convention as geometry/utils/getStripOutwardOrientation (+1 =
// left of a → b), which only knows outer loops: here the openings count.
//
// Returns null when the host does not settle it (inner line: material on
// both sides).
//
//   segment — { a: {x, y}, b: {x, y} } in its drawing direction
//   model   — buildHostPartsModel(...) ({ contour, cuts })
//
// Pure.

// Probe distance off the segment, as a fraction of its length.
const PROBE_RATIO = 0.02;

function pointInLoop(x, y, loop) {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const pi = loop[i];
    const pj = loop[j];
    if (
      pi.y > y !== pj.y > y &&
      x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y) + pi.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export default function getHostSegmentOutwardOrientation(segment, model) {
  const { a, b } = segment ?? {};
  if (!a || !b || !model?.contour) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return null;

  const isMaterial = (x, y) =>
    pointInLoop(x, y, model.contour) &&
    !(model.cuts ?? []).some((cut) => pointInLoop(x, y, cut));

  const eps = len * PROBE_RATIO;
  const nx = (-dy / len) * eps;
  const ny = (dx / len) * eps;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const left = isMaterial(mx + nx, my + ny);
  const right = isMaterial(mx - nx, my - ny);
  if (left === right) return null;
  // Material on the left → band on the right, and conversely.
  return left ? -1 : 1;
}
