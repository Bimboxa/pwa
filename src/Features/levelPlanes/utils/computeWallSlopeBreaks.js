// « Caler les murs » — vertices added to the walls where the level planes
// change along them.
//
// A wall can only follow its planes with a vertex wherever they change: on
// the OUTLINE of a plane (the wall enters / leaves it, or passes to the next
// plane) and on its INNER LINES (ridge, valley: a faceted plane changes of
// slope there). expandWallsWithSlopeBreaks adds those vertices to the resolved
// walls (in memory): where such a line crosses a wall segment, and where one
// of its points lies ON a wall segment (the corner of a plane, a ridge
// reaching the outline the wall is drawn on). The fit (computeWallsLevelFit)
// then runs on the expanded walls, cuts them on the steps and drops the added
// vertices that turned out useless.
//
// An added vertex starts with the offsets of the wall at that place (linear
// interpolation of its two neighbours): only what the fit writes moves.
// Straight segments only: an arc of a wall is left alone.
//
// Pixel space of the base map (resolved annotations). Import-free so it runs
// under node.

// An end of a break line this close to the wall is the SAME place: the wall
// reuses its point (shared id — the project's convention for a junction).
const SHARE_EPS_PX = 0.05;
const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const isXY = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

const isArcControl = (p) => p?.type === "circle";

const lerp = (a, b, t) => a + t * (b - a);

// Places of segment a → b where the break lines cross it or end on it:
// [{t, x, y, sharedId}], sorted, one per place.
function getSegmentBreaks(a, b, breakSegments, tolerancePx) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length <= 2 * tolerancePx || length < 1e-9) return [];
  const margin = Math.max(tolerancePx, SHARE_EPS_PX) / length;
  const found = [];

  const push = (t, point, sharedId) => {
    if (!(t > margin && t < 1 - margin)) return;
    const twin = found.find(
      (f) => Math.abs(f.t - t) * length <= Math.max(tolerancePx, SHARE_EPS_PX)
    );
    if (twin) {
      // the shared point wins: it is the exact place of the break
      if (sharedId && !twin.sharedId) {
        Object.assign(twin, { t, x: point.x, y: point.y, sharedId });
      }
      return;
    }
    found.push({ t, x: point.x, y: point.y, sharedId: sharedId ?? null });
  };

  for (const segment of breakSegments ?? []) {
    const p = segment?.a;
    const q = segment?.b;
    if (!isXY(p) || !isXY(q)) continue;

    // an end of the break line lying on the wall
    for (const end of [p, q]) {
      const t = ((end.x - a.x) * dx + (end.y - a.y) * dy) / (length * length);
      const foot = { x: a.x + t * dx, y: a.y + t * dy };
      const distance = Math.hypot(end.x - foot.x, end.y - foot.y);
      if (distance > tolerancePx && distance > SHARE_EPS_PX) continue;
      if (distance <= SHARE_EPS_PX && end.id) push(t, end, end.id);
      else push(t, foot, null);
    }

    // the break line crossing the wall
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / det;
    const u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / det;
    if (u < 0 || u > 1) continue;
    push(t, { x: a.x + t * dx, y: a.y + t * dy }, null);
  }

  return found.sort((f, g) => f.t - g.t);
}

/**
 * @param {Object} args
 * @param {Array<{id, closeLine?, points: Array<{id, x, y, type?, offsetTop,
 *   offsetBottom}>}>} args.walls - resolved walls (px)
 * @param {Array<{breakSegments?: Array<{a: {x, y, id?}, b: {x, y, id?}}>}>}
 *   args.planes - resolved planes (px) with their break lines
 * @param {number} [args.tolerancePx]
 * @returns {{walls: Array, insertionsByWallId: Object<string, Array<{tempId,
 *   x, y, sharedId, afterPointId, beforePointId}>>}} the walls with the added
 *   vertices (`_inserted: true`, temporary ids) and, per wall, where each one
 *   goes: between the consecutive points `afterPointId` → `beforePointId`.
 */
export default function expandWallsWithSlopeBreaks({
  walls,
  planes,
  tolerancePx = 0,
}) {
  const breakSegments = (planes ?? []).flatMap((p) => p?.breakSegments ?? []);
  const insertionsByWallId = {};
  if (breakSegments.length === 0) {
    return { walls: walls ?? [], insertionsByWallId };
  }

  let counter = 0;
  const expanded = (walls ?? []).map((wall) => {
    const points = wall?.points ?? [];
    const count = points.length;
    if (count < 2) return wall;
    const usedIds = new Set(points.map((p) => p?.id));
    const insertions = [];
    const next = [];
    const segmentCount = wall.closeLine ? count : count - 1;

    points.forEach((a, i) => {
      next.push(a);
      if (i >= segmentCount) return;
      const b = points[(i + 1) % count];
      if (!a?.id || !b?.id || !isXY(a) || !isXY(b)) return;
      if (isArcControl(a) || isArcControl(b)) return;
      for (const found of getSegmentBreaks(a, b, breakSegments, tolerancePx)) {
        // a point the wall already goes through elsewhere is not shared twice
        const sharedId =
          found.sharedId && !usedIds.has(found.sharedId)
            ? found.sharedId
            : null;
        if (sharedId) usedIds.add(sharedId);
        const tempId = `__slope_break_${(counter += 1)}`;
        next.push({
          id: tempId,
          type: "square",
          x: found.x,
          y: found.y,
          offsetBottom: lerp(num(a.offsetBottom), num(b.offsetBottom), found.t),
          offsetTop: lerp(num(a.offsetTop), num(b.offsetTop), found.t),
          _inserted: true,
        });
        insertions.push({
          tempId,
          x: found.x,
          y: found.y,
          sharedId,
          afterPointId: a.id,
          beforePointId: b.id,
        });
      }
    });

    if (insertions.length === 0) return wall;
    insertionsByWallId[wall.id] = insertions;
    return { ...wall, points: next };
  });

  return { walls: expanded, insertionsByWallId };
}
