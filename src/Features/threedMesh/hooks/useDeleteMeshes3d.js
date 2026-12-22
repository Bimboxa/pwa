import db from "App/db/db";
import { pushUndo } from "App/db/undoManager";

// Returns a `deleteMeshes3d(ids)` function. The soft-delete middleware turns
// the delete into a `deletedAt` stamp; numbers are never reused since the
// allocation reads soft-deleted rows too. The deletion is one undo step
// (db.meshes3d has no undo hooks: the rows are recorded here).
export default function useDeleteMeshes3d() {
  return async (mesh3dIds) => {
    const ids = [...new Set((mesh3dIds || []).filter(Boolean))];
    if (!ids.length) return;
    const rows = (await db.meshes3d.bulkGet(ids)).filter(
      (row) => row && !row.deletedAt
    );
    if (!rows.length) return;
    await db.meshes3d.bulkDelete(rows.map((row) => row.id));
    pushUndo({ type: "delete_rows", table: "meshes3d", rows });
  };
}
