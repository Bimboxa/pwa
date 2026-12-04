import { useSelector } from "react-redux";

import createReferencePointService from "../services/createReferencePointService";
import getReferencePointWorldFromBaseMapPx from "../utils/getReferencePointWorldFromBaseMapPx";

// Commit of the 2D placement tool: async (points) => point | null, `points`
// being the single clicked point in the pixel frame of `baseMap`'s
// annotations. The reference point is created IN THE PLANE of the base map,
// at the matching world position. The tool stays armed.
export default function useCommitReferencePoint2d(baseMap) {
  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  // main

  return async function commitReferencePoint2d(points) {
    const px = points?.[0];
    if (!px || !projectId || !scopeId) return null;
    const position = getReferencePointWorldFromBaseMapPx(px, baseMap);
    if (!position) return null;
    try {
      return await createReferencePointService({
        projectId,
        scopeId,
        position,
      });
    } catch (error) {
      console.error("[referencePoints] creation failed", error);
      return null;
    }
  };
}
