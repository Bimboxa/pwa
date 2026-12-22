import db from "App/db/db";

import getNextLevelPlaneLabel from "../utils/getNextLevelPlaneLabel";
import { isLevelPlane } from "../utils/levelPlanePredicates";

// Default label of a new level plane of the scope ("PN-01", "PN-02"…), read
// from Dexie: shared by the 2D and the 3D commits.
export default async function getNextLevelPlaneLabelService({
  projectId,
  scopeId,
}) {
  if (!projectId) return getNextLevelPlaneLabel([]);
  const rows = await db.annotations
    .where("projectId")
    .equals(projectId)
    .filter(
      (a) =>
        !a.deletedAt &&
        isLevelPlane(a) &&
        (a.scopeId ?? null) === (scopeId ?? null)
    )
    .toArray();
  return getNextLevelPlaneLabel(rows.map((a) => a.label));
}
