import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import getNextAnchorNetworkName from "../utils/getNextAnchorNetworkName";

// Creates an anchor network of the scope on a base map. `points`: [{x, y}]
// NORMALIZED to [0..1] vs the image size of the base map (like db.points).
// The first point starts locked (the points after it follow a drag — see
// computeAnchorNetworkMove). Its name is the next free "Réseau <n>".
export default async function createAnchorNetworkService({
  projectId,
  scopeId,
  baseMapId,
  points,
}) {
  if (!projectId || !scopeId || !baseMapId)
    throw new Error("projectId, scopeId and baseMapId are required");
  const valid = (points ?? []).filter(
    (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)
  );
  if (valid.length < 2) throw new Error("a network needs two points");

  const existing = await db.anchorNetworks
    .where("[projectId+scopeId]")
    .equals([projectId, scopeId])
    .toArray();
  const names = existing.filter((n) => !n.deletedAt).map((n) => n.name);

  const network = {
    id: nanoid(),
    projectId,
    scopeId,
    baseMapId,
    name: getNextAnchorNetworkName(names),
    points: valid.map((p, index) => ({
      id: nanoid(),
      x: p.x,
      y: p.y,
      locked: index === 0,
    })),
  };
  await db.anchorNetworks.add(network);
  return network;
}
