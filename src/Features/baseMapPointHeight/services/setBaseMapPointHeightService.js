import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import setBaseMapPositionService from "Features/referencePoints/services/setBaseMapPositionService";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";

import db from "App/db/db";

// Translates a base map vertically so that a point of it, currently at the
// absolute altitude `worldY` (m, world Y of the 3D scene), ends up at
// `altitude`. A pure translation: valid for horizontal and vertical base
// maps. Returns the new position, or null when nothing was written.
export default async function setBaseMapPointHeightService({
  baseMapId,
  worldY,
  altitude,
  dispatch,
}) {
  if (!baseMapId) return null;
  if (!Number.isFinite(worldY) || !Number.isFinite(altitude)) return null;
  const record = await db.baseMaps.get(baseMapId);
  if (!record) return null;
  const { position } = getBaseMapTransform(record);
  const nextPosition = { ...position, y: position.y + (altitude - worldY) };
  await setBaseMapPositionService({
    baseMapId,
    position: nextPosition,
    dispatch,
  });
  // The 3D snap index must follow the moved geometry.
  dispatch?.(bumpSnapIndexEpoch());
  return nextPosition;
}
