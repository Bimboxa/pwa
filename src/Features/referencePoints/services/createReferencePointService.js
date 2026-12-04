import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import getNextReferencePointName from "../utils/getNextReferencePointName";

// Creates a reference point of the scope at the world position {x, y, z}
// (Three.js frame, metres). Its name is the next free "R<n>" of the scope.
export default async function createReferencePointService({
  projectId,
  scopeId,
  position,
}) {
  if (!projectId || !scopeId)
    throw new Error("projectId and scopeId are required");
  const { x, y, z } = position ?? {};
  if (![x, y, z].every(Number.isFinite))
    throw new Error("a finite world position is required");

  const existing = await db.referencePoints
    .where("[projectId+scopeId]")
    .equals([projectId, scopeId])
    .toArray();
  const names = existing.filter((p) => !p.deletedAt).map((p) => p.name);

  const point = {
    id: nanoid(),
    projectId,
    scopeId,
    name: getNextReferencePointName(names),
    x,
    y,
    z,
  };
  await db.referencePoints.add(point);
  return point;
}
