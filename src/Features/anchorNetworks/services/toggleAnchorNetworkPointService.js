import db from "App/db/db";

// Toggles the anchoring of one point of a network. Anchored (default): the
// annotation vertices lying on the point follow it; off: the point moves
// alone.
export default async function toggleAnchorNetworkPointService(
  networkId,
  pointId
) {
  if (!networkId || !pointId) return;
  const network = await db.anchorNetworks.get(networkId);
  if (!network || network.deletedAt) return;
  const points = (network.points ?? []).map((p) =>
    p.id === pointId ? { ...p, anchored: p.anchored === false } : p
  );
  await db.anchorNetworks.update(networkId, { points });
}
