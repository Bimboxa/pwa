import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import { getBaseMapVectorPackFileName } from "Features/vectorImport/utils/vectorImportSource";

// Whether the active base map of the 2D editor carries vectors (vector pack
// of a DXF / SVG / PDF import): gates the bottom bar « Vecteurs » selector
// in the 2D editors.
export default function useMainBaseMapHasVectors() {
  const baseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const baseMapsUpdatedAt = useSelector((s) => s.baseMaps.baseMapsUpdatedAt);
  return (
    useLiveQuery(async () => {
      if (!baseMapId) return false;
      const baseMap = await db.baseMaps.get(baseMapId);
      return Boolean(
        baseMap && !baseMap.deletedAt && getBaseMapVectorPackFileName(baseMap)
      );
    }, [baseMapId, baseMapsUpdatedAt]) ?? false
  );
}
