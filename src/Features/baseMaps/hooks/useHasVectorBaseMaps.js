import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import { getBaseMapVectorPackFileName } from "Features/vectorImport/utils/vectorImportSource";

// Whether the project has a base map carrying vectors (vector pack of a
// DXF / SVG / PDF import): gates the bottom bar « Vecteurs » selector.
export default function useHasVectorBaseMaps() {
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const baseMapsUpdatedAt = useSelector((s) => s.baseMaps.baseMapsUpdatedAt);
  return (
    useLiveQuery(async () => {
      if (!projectId) return false;
      const count = await db.baseMaps
        .where("projectId")
        .equals(projectId)
        .filter((b) => !b.deletedAt && Boolean(getBaseMapVectorPackFileName(b)))
        .count();
      return count > 0;
    }, [projectId, baseMapsUpdatedAt]) ?? false
  );
}
