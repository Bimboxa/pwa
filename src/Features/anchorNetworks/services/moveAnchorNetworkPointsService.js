import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

// Commit of a network move: writes the new positions of the network points
// and of the annotation vertices they carry, in ONE transaction (one undo
// step).
// - `points`: the network points after the move, pixel frame of the base map;
// - `pointMoves`: { [db.points id]: {x, y} } (px) — connected vertices;
// - `imageSize`: { width, height } of the base map (px → [0..1]).
// Returns the ids of the moved db.points.
export default async function moveAnchorNetworkPointsService({
  networkId,
  points,
  pointMoves,
  imageSize,
}) {
  const { width, height } = imageSize ?? {};
  if (!networkId || !(width > 0) || !(height > 0)) return [];
  const network = await db.anchorNetworks.get(networkId);
  if (!network || network.deletedAt) return [];

  const pxById = new Map((points ?? []).map((p) => [p.id, p]));
  const nextPoints = (network.points ?? []).map((p) => {
    const px = pxById.get(p.id);
    if (!px || !Number.isFinite(px.x) || !Number.isFinite(px.y)) return p;
    return { ...p, x: px.x / width, y: px.y / height };
  });

  const vertexChanges = Object.entries(pointMoves ?? {})
    .filter(([, pos]) => Number.isFinite(pos?.x) && Number.isFinite(pos?.y))
    .map(([key, pos]) => ({
      key,
      changes: { x: pos.x / width, y: pos.y / height },
    }));

  await withUndoGroup(async () => {
    await db.transaction("rw", [db.anchorNetworks, db.points], async () => {
      await db.anchorNetworks.update(networkId, { points: nextPoints });
      if (vertexChanges.length > 0) await db.points.bulkUpdate(vertexChanges);
    });
  });
  return vertexChanges.map((c) => c.key);
}
