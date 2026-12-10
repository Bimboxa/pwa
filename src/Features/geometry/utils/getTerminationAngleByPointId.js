// Orientation of the "Terminaison" POINT annotations: a POINT snapped on a line
// shares the `db.points` id of one of its vertices (its only link to it), so
// the lines are indexed by point id.
//
// Returns Map<pointId, angle>: angle (radians, atan2 in the points' space) of
// the direction pointing AWAY from the line along the connected segment — the
// termination bar is drawn at 90° to it, its pattern on that side.
// - end of an open line: away from the line's last / first segment;
// - any other vertex: along the incoming segment.
// A line end wins over an inner vertex when a point is shared by several lines.
//
// Pure.

const LINE_TYPES = ["POLYLINE", "STRIP", "POLYGON"];

// Isolated termination (no connected segment): pattern on the left.
export const DEFAULT_TERMINATION_ANGLE = Math.PI;

export default function getTerminationAngleByPointId(annotations) {
  const angleById = new Map();
  const isEndById = new Map();

  function set(id, from, to, isEnd) {
    if (!id || !from || !to) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (dx === 0 && dy === 0) return;
    if (angleById.has(id) && (isEndById.get(id) || !isEnd)) return;
    angleById.set(id, Math.atan2(dy, dx));
    isEndById.set(id, isEnd);
  }

  (annotations ?? []).forEach((annotation) => {
    if (!LINE_TYPES.includes(annotation?.type)) return;
    const points = annotation.points ?? [];
    const n = points.length;
    if (n < 2) return;
    const closed =
      annotation.type === "POLYGON" || Boolean(annotation.closeLine);
    points.forEach((point, i) => {
      if (!closed && i === 0) set(point.id, points[1], point, true);
      else if (!closed && i === n - 1)
        set(point.id, points[n - 2], point, true);
      else set(point.id, points[(i - 1 + n) % n], point, false);
    });
  });

  return angleById;
}
