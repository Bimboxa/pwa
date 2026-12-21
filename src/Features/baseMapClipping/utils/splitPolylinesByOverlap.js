// Splits polylines into the parts lying on lines that already exist and the
// parts that are new (« Vectoriser » preview: the duplicates are shown in
// red, and may be left out of the creation).
//
// A portion of a segment is a duplicate when an existing segment runs along
// it: nearly parallel (`maxSin`), closer than `tol`, over more than `minLen`
// (a line merely crossing it is not a duplicate).
//
// polylines: [{points: [{x, y, joint?}], closed}];
// existingSegments: [{a: {x, y}, b: {x, y}}] — same unit (metres).
// → [{points, closed, duplicate}]: the parts, in order. A polyline without
// any duplicate portion comes back whole (closed kept); a cut one comes back
// as open parts (the `joint` of the original vertices is kept).
export default function splitPolylinesByOverlap(
  polylines,
  existingSegments,
  { tol = 0.005, maxSin = 0.05, minLen = 0.01 } = {}
) {
  const existing = (existingSegments || []).map(({ a, b }) => ({
    a,
    b,
    minX: Math.min(a.x, b.x) - tol,
    maxX: Math.max(a.x, b.x) + tol,
    minY: Math.min(a.y, b.y) - tol,
    maxY: Math.max(a.y, b.y) + tol,
  }));

  const parts = [];
  (polylines || []).forEach((polyline) => {
    const source = polyline?.points || [];
    if (source.length < 2) return;
    const ring = polyline.closed ? [...source, source[0]] : source;

    // one run = consecutive portions of the same kind
    const runs = [];
    const append = (from, to, duplicate) => {
      const last = runs[runs.length - 1];
      if (last && last.duplicate === duplicate) last.points.push(to);
      else runs.push({ points: [from, to], duplicate });
    };

    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i];
      const b = ring[i + 1];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(length > 0)) continue;
      const intervals = getOverlapIntervals(a, b, length, existing, {
        tol,
        maxSin,
        minLen,
      });
      const at = (t) =>
        t <= 0
          ? a
          : t >= length
            ? b
            : {
                x: a.x + ((b.x - a.x) * t) / length,
                y: a.y + ((b.y - a.y) * t) / length,
              };
      let cursor = 0;
      intervals.forEach(([t0, t1]) => {
        if (t0 > cursor) append(at(cursor), at(t0), false);
        append(at(t0), at(t1), true);
        cursor = t1;
      });
      if (cursor < length) append(at(cursor), b, false);
    }

    if (runs.length === 1) {
      parts.push({
        points: source,
        closed: Boolean(polyline.closed),
        duplicate: runs[0].duplicate,
      });
      return;
    }
    runs.forEach((run) =>
      parts.push({
        points: run.points,
        closed: false,
        duplicate: run.duplicate,
      })
    );
  });
  return parts;
}

// Merged [t0, t1] intervals (distances from a along a→b) covered by existing
// segments.
function getOverlapIntervals(a, b, length, existing, { tol, maxSin, minLen }) {
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);

  const intervals = [];
  for (const e of existing) {
    if (e.maxX < minX || e.minX > maxX || e.maxY < minY || e.minY > maxY)
      continue;
    const ex = e.b.x - e.a.x;
    const ey = e.b.y - e.a.y;
    const eLength = Math.hypot(ex, ey);
    if (!(eLength > 0)) continue;
    if (Math.abs(ux * ey - uy * ex) / eLength > maxSin) continue;

    // along (t) and across (d) coordinates of the existing ends
    const tc = (e.a.x - a.x) * ux + (e.a.y - a.y) * uy;
    const dc = (e.a.x - a.x) * -uy + (e.a.y - a.y) * ux;
    const td = (e.b.x - a.x) * ux + (e.b.y - a.y) * uy;
    const dd = (e.b.x - a.x) * -uy + (e.b.y - a.y) * ux;

    // part of the existing segment inside the band |d| ≤ tol
    let s0 = 0;
    let s1 = 1;
    if (Math.abs(dd - dc) < 1e-12) {
      if (Math.abs(dc) > tol) continue;
    } else {
      const sa = (-tol - dc) / (dd - dc);
      const sb = (tol - dc) / (dd - dc);
      s0 = Math.max(0, Math.min(sa, sb));
      s1 = Math.min(1, Math.max(sa, sb));
      if (s0 >= s1) continue;
    }
    const tA = tc + (td - tc) * s0;
    const tB = tc + (td - tc) * s1;
    const t0 = Math.max(0, Math.min(tA, tB));
    const t1 = Math.min(length, Math.max(tA, tB));
    if (t1 - t0 >= Math.min(minLen, length)) intervals.push([t0, t1]);
  }
  if (intervals.length < 2) return intervals;

  intervals.sort((p, q) => p[0] - q[0]);
  const merged = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const last = merged[merged.length - 1];
    if (intervals[i][0] <= last[1] + 1e-9)
      last[1] = Math.max(last[1], intervals[i][1]);
    else merged.push(intervals[i]);
  }
  return merged;
}
