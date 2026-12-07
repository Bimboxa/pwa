import buildInnerLineCommit from "./buildInnerLineCommit";

// Lays a list of 2-point segments as inner lines of a POLYGON, one after the
// other, with the rules of the « Ligne intérieure » command (see
// buildInnerLineCommit): vertex reuse, contour vertex insertion, split of the
// lines they end on or cross — a segment crosses the ones laid before it.
//
//   segments: [{ points: [drawnPoint, drawnPoint], lineProps? }] (pixels)
//
// Returns the annotation and the positions after the last segment, the
// db.points rows to add (pixels) and the accumulated row changes (a null
// value: field to remove).
export default function applyInnerLineSegments({
  annotation,
  positions,
  segments,
  makeId,
  tolerance = 1,
}) {
  let next = { ...annotation };
  const pos = new Map(positions);
  const pointRows = [];
  const updates = {};

  for (const segment of segments || []) {
    const commit = buildInnerLineCommit({
      annotation: next,
      positions: pos,
      drawnPoints: segment.points,
      makeId,
      tolerance,
      lineProps: segment.lineProps || null,
    });
    if (!commit) continue;
    for (const row of commit.pointRows) {
      pos.set(row.id, { x: row.x, y: row.y });
      pointRows.push(row);
    }
    for (const [key, value] of Object.entries(commit.updates)) {
      updates[key] = value;
      if (value === null) {
        next = { ...next };
        delete next[key];
      } else {
        next = { ...next, [key]: value };
      }
    }
  }

  return { annotation: next, positions: pos, pointRows, updates };
}
