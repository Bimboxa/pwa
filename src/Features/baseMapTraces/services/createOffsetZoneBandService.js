import { withUndoGroup } from "App/db/undoManager";

import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import createOffsetZonesService from "Features/offsetZones/services/createOffsetZonesService";

/**
 * Creates an offset zone that is a full-height vertical band of the base map
 * image, between the normalized abscissas `x0` and `x1`, shifted by
 * `zoneOffset` meters along the normal. One undo step.
 *
 * @returns {Promise<string|null>} id of the zone
 */
export default async function createOffsetZoneBandService({
  baseMapId,
  projectId,
  x0,
  x1,
  zoneOffset,
  dispatch,
}) {
  if (!baseMapId || !(x1 > x0)) return null;
  const { zoneIds } = await withUndoGroup(() =>
    createOffsetZonesService({
      baseMapId,
      projectId,
      zones: [
        {
          label: null,
          offset: Number(zoneOffset) || 0,
          polygon: [
            { x: x0, y: 0 },
            { x: x1, y: 0 },
            { x: x1, y: 1 },
            { x: x0, y: 1 },
          ],
        },
      ],
      dispatch,
    })
  );
  dispatch?.(bumpSnapIndexEpoch());
  return zoneIds?.[0] ?? null;
}
