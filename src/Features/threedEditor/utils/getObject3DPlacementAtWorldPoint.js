import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import worldToBaseMapNormalized from "Features/baseMaps/js/worldToBaseMapNormalized";
import pickHostBaseMap from "Features/threedDrawing/utils/pickHostBaseMap";

import { getActiveThreedEditor } from "../services/threedEditorRegistry";

// Landing spot of an OBJECT_3D at a given world point (a reference point):
// { host, xNorm, yNorm, offset } | null — same shape as the cursor target of
// createObject3DPlacementTargetResolver. The host is the horizontal base map
// whose footprint best holds the point (the nearest plane on a tie); the
// base maps loaded in the 3D editor win over `fallbackBaseMaps` (records).
export default function getObject3DPlacementAtWorldPoint(
  worldPoint,
  fallbackBaseMaps
) {
  if (!worldPoint) return null;
  const imagesManager = getActiveThreedEditor()?.sceneManager?.imagesManager;
  const loaded = Object.values(imagesManager?.baseMapsMap ?? {});
  const candidates = (loaded.length ? loaded : (fallbackBaseMaps ?? [])).filter(
    (baseMap) => getBaseMapTransform(baseMap).orientation !== "VERTICAL"
  );
  const host = pickHostBaseMap([worldPoint], candidates);
  const projected = host && worldToBaseMapNormalized(worldPoint, host);
  if (!projected) return null;
  return {
    host,
    xNorm: projected.x,
    yNorm: projected.y,
    offset: projected.offset,
  };
}
