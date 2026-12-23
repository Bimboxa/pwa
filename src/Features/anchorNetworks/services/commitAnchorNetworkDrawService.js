import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { getAnchorNetworkSegments } from "../utils/anchorNetworkGraph";
import getNextAnchorNetworkName from "../utils/getNextAnchorNetworkName";
import mergeAnchorNetworkDraw from "../utils/mergeAnchorNetworkDraw";

// Commit of a drawn line of anchor points on a base map.
// - `draw`: buildAnchorNetworkDraw output, pixel frame of the base map;
// - `imageSize`: { width, height } of the base map (px → [0..1]).
// The line joins the networks of the scope it meets on that base map
// (mergeAnchorNetworkDraw): they all become ONE network — the first one met
// keeps its id and name, the others are soft-deleted. Meeting none, it is a
// new network, named with the next free "Réseau <n>", whose first point
// starts locked (see getAnchorNetworkMoveSetup).
// One transaction, one undo step. Returns the stored network.
export default async function commitAnchorNetworkDrawService({
  projectId,
  scopeId,
  baseMapId,
  draw,
  imageSize,
}) {
  const { width, height } = imageSize ?? {};
  if (!projectId || !scopeId || !baseMapId)
    throw new Error("projectId, scopeId and baseMapId are required");
  if (!(width > 0) || !(height > 0)) throw new Error("no image size");
  if (!(draw?.points?.length >= 2) || !draw.segments?.length)
    throw new Error("a network needs two points");

  const existing = (
    await db.anchorNetworks
      .where("[projectId+scopeId]")
      .equals([projectId, scopeId])
      .toArray()
  ).filter((n) => !n.deletedAt);
  const onBaseMap = existing
    .filter((n) => n.baseMapId === baseMapId)
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));

  const merged = mergeAnchorNetworkDraw({
    networks: onBaseMap.map((n) => ({
      id: n.id,
      points: (n.points ?? []).map((p) => ({
        ...p,
        x: p.x * width,
        y: p.y * height,
      })),
      segments: getAnchorNetworkSegments(n),
    })),
    draw,
    createId: nanoid,
  });
  if (merged.points.length < 2 || merged.segments.length === 0)
    throw new Error("a network needs two points");

  const [targetId, ...absorbedIds] = merged.networkIds;
  // Stored points of the met networks are kept as they are (no px round
  // trip); the new ones are normalized.
  const stored = new Map();
  onBaseMap.forEach((n) =>
    (n.points ?? []).forEach((p) => stored.set(p.id, p))
  );
  const points = merged.points.map((p, index) =>
    p.isNew
      ? {
          id: p.id,
          x: p.x / width,
          y: p.y / height,
          locked: !targetId && index === 0,
        }
      : stored.get(p.id)
  );
  const segments = merged.segments;

  let network;
  await withUndoGroup(async () => {
    await db.transaction("rw", [db.anchorNetworks], async () => {
      if (targetId) {
        await db.anchorNetworks.update(targetId, { points, segments });
        // One by one: the soft-delete middleware path of
        // deleteAnchorNetworkService.
        for (const id of absorbedIds) await db.anchorNetworks.delete(id);
        network = {
          ...onBaseMap.find((n) => n.id === targetId),
          points,
          segments,
        };
      } else {
        network = {
          id: nanoid(),
          projectId,
          scopeId,
          baseMapId,
          name: getNextAnchorNetworkName(existing.map((n) => n.name)),
          points,
          segments,
        };
        await db.anchorNetworks.add(network);
      }
    });
  });
  return network;
}
