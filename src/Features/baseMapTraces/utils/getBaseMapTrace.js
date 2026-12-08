import baseMapPointToBaseMap from "Features/baseMaps/js/baseMapPointToBaseMap";

// Trace of a VERTICAL base map (`source`) on a HORIZONTAL one (`host`), in
// HOST pixels:
//   - `a` / `b`: where the left (x = 0) and right (x = 1) edges of the source
//     image land on the plan;
//   - `normalPxPerM`: host px vector of ONE metre along the source normal
//     (local +Z, the positive direction of an offset zone's `zoneOffset`).
// Returns null when one of the base maps cannot be projected.

function getSize(baseMap) {
  return typeof baseMap?.getImageSize === "function"
    ? baseMap.getImageSize()
    : baseMap?.image?.imageSize;
}

export default function getBaseMapTrace({ source, host }) {
  const size = getSize(host);
  if (!size?.width || !size?.height) return null;

  const project = (x, altitude = 0) => {
    const rel = baseMapPointToBaseMap({ x, y: 0.5 }, source, host, {
      altitude,
    });
    if (!rel) return null;
    return { x: rel.x * size.width, y: rel.y * size.height };
  };

  const a = project(0);
  const b = project(1);
  const mid = project(0.5);
  const lifted = project(0.5, 1);
  if (!a || !b || !mid || !lifted) return null;

  return {
    a,
    b,
    normalPxPerM: { x: lifted.x - mid.x, y: lifted.y - mid.y },
  };
}

/** Host px of the point at abscissa `t` [0..1] of the trace, shifted by `offset` metres. */
export function getTracePoint(trace, t, offset = 0) {
  return {
    x: trace.a.x + (trace.b.x - trace.a.x) * t + trace.normalPxPerM.x * offset,
    y: trace.a.y + (trace.b.y - trace.a.y) * t + trace.normalPxPerM.y * offset,
  };
}
