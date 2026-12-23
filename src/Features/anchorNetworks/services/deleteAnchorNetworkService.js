import db from "App/db/db";

// Soft-deletes an anchor network (undoable). The annotations keep their
// geometry.
export default async function deleteAnchorNetworkService(id) {
  if (!id) return;
  await db.anchorNetworks.delete(id);
}
