import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";

import syncRevolutionAxesFromVerticalBaseMapService from "Features/revolutionAxes/services/syncRevolutionAxesFromVerticalBaseMapService";
import resyncRevolutionAxisPlacementsService from "Features/elevation/services/resyncRevolutionAxisPlacementsService";

import db from "App/db/db";

// Persists the 3D `position` ({x, y, z}, world) of a base map, with the same
// follow-ups as the 3D « move base map » drop (threedBaseMapMove): a moved
// elevation drags its revolution axes along on the plan, a moved plan drags
// the elevations posed by the axes it hosts.
export default async function setBaseMapPositionService({
  baseMapId,
  position,
  dispatch,
}) {
  if (!baseMapId || !position) return;
  const { x, y, z } = position;
  if (![x, y, z].every(Number.isFinite)) return;
  await db.baseMaps.update(baseMapId, { position: { x, y, z } });
  dispatch?.(triggerBaseMapsUpdate());
  await syncRevolutionAxesFromVerticalBaseMapService({ baseMapId, dispatch });
  await resyncRevolutionAxisPlacementsService({
    planBaseMapId: baseMapId,
    dispatch,
  });
}
