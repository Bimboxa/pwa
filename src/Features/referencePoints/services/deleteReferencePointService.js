import db from "App/db/db";

// Soft-deletes a reference point (undoable).
export default async function deleteReferencePointService(id) {
  if (!id) return;
  await db.referencePoints.delete(id);
}
