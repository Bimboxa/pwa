import db from "App/db/db";

import resolvePoints from "Features/annotations/utils/resolvePoints";
import baseMapWorldToLocal from "Features/baseMaps/js/baseMapWorldToLocal";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import getAnnotationRingsWorld from "Features/threedDrawing/utils/getAnnotationRingsWorld";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";

// The profile of the « Révolution » command: the POLYLINE `annotationId` as
// ordered 3D points in its base map's LOCAL metre frame (x, y in the plan, z
// along its normal — the frame of a mesh3d local mesh), arcs baked, vertex
// offsets and risers applied (getAnnotationRingsWorld).
//
// editor: the active 3D editor (the base map as displayed, its scene group).
//
// Returns { annotation, metrics, baseMapGroup, profile, closed } — annotation
// = the raw db row — or null when the profile cannot be read.
export default async function loadRevolveProfileService({
  annotationId,
  editor,
}) {
  const imagesManager = editor?.sceneManager?.imagesManager;
  if (!annotationId || !imagesManager) return null;

  const annotation = await db.annotations.get(annotationId);
  if (
    !annotation ||
    annotation.deletedAt ||
    annotation.type !== "POLYLINE" ||
    annotation.isMesh3d
  ) {
    return null;
  }
  const baseMap = imagesManager.baseMapsMap?.[annotation.baseMapId];
  const baseMapGroup = imagesManager.getGroup?.(annotation.baseMapId);
  const metrics = getBaseMapForRender(baseMap);
  if (!baseMap || !baseMapGroup || !metrics?.meterByPx) return null;

  const ids = (annotation.points || []).map((ref) => ref?.id).filter(Boolean);
  const rows = ids.length ? await db.points.bulkGet(ids) : [];
  const pointsIndex = {};
  for (const row of rows) {
    if (row) pointsIndex[row.id] = row;
  }
  const resolved = {
    ...annotation,
    points: resolvePoints({
      points: annotation.points,
      pointsIndex,
      imageSize: { width: metrics.imageWidth, height: metrics.imageHeight },
    }),
  };

  const ring = getAnnotationRingsWorld(resolved, baseMap)?.[0]?.ring ?? [];
  if (ring.length < 2) return null;
  // Back through the very transform the rings were built with: the exact
  // local frame, whatever the group's live pose.
  const transform = getBaseMapTransform(baseMap);
  const profile = ring.map((point) => {
    const local = baseMapWorldToLocal(point, transform);
    return { x: local.x, y: local.y, z: local.z };
  });

  return {
    annotation,
    metrics,
    baseMapGroup,
    profile,
    closed: annotation.closeLine === true && profile.length > 2,
  };
}
