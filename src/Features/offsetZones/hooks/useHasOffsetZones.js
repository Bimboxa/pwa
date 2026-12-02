import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import { isOffsetZone } from "../utils/offsetZonePredicates";

/** Whether the selected project holds at least one offset zone. */
export default function useHasOffsetZones({ skip } = {}) {
  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);

  const hasZones = useLiveQuery(async () => {
    if (skip || !projectId) return false;
    const zone = await db.annotations
      .where("projectId")
      .equals(projectId)
      .filter((a) => !a.deletedAt && isOffsetZone(a))
      .first();
    return Boolean(zone);
  }, [skip, projectId]);

  return Boolean(hasZones);
}
