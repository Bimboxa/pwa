import db from "App/db/db";

// Toggles the lock of one point of a network. A locked point marks the side
// of the chain that stays in place when another point is dragged (see
// getAnchorNetworkMovingSide).
export default async function toggleAnchorNetworkPointService(
  networkId,
  pointId
) {
  if (!networkId || !pointId) return;
  const network = await db.anchorNetworks.get(networkId);
  if (!network || network.deletedAt) return;
  const points = (network.points ?? []).map((p) =>
    p.id === pointId ? { ...p, locked: !p.locked } : p
  );
  await db.anchorNetworks.update(networkId, { points });
}
