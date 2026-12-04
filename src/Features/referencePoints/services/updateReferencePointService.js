import db from "App/db/db";

const COORDS = ["x", "y", "z"];

// Updates the name, the world coordinates and / or the `positionLocked` flag
// of a reference point. Unknown fields, empty names and non-finite
// coordinates are dropped.
export default async function updateReferencePointService(id, updates) {
  if (!id || !updates) return;
  const patch = {};
  if (typeof updates.positionLocked === "boolean") {
    patch.positionLocked = updates.positionLocked;
  }
  if (typeof updates.name === "string") {
    const name = updates.name.trim();
    if (name) patch.name = name;
  }
  COORDS.forEach((key) => {
    if (Number.isFinite(updates[key])) patch[key] = updates[key];
  });
  if (Object.keys(patch).length === 0) return;
  await db.referencePoints.update(id, patch);
}
