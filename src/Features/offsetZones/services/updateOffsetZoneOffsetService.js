import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

/**
 * Writes the shift of an offset zone along the normal of its base map
 * (meters, signed). One undo step.
 */
export default async function updateOffsetZoneOffsetService({
  zoneId,
  zoneOffset,
  dispatch,
}) {
  const value = Number(zoneOffset);
  if (!zoneId || !Number.isFinite(value)) return { ok: false };
  await withUndoGroup(() =>
    db.annotations.update(zoneId, { zoneOffset: value })
  );
  dispatch?.(triggerAnnotationsUpdate());
  // The annotations of the zone moved in 3D: their snap targets too.
  dispatch?.(bumpSnapIndexEpoch());
  return { ok: true, zoneOffset: value };
}
