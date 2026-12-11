import db from "App/db/db";

import getCoincidentConsecutivePointIndices, {
  COINCIDENT_POINTS_EPS,
} from "../utils/getCoincidentConsecutivePointIndices";
import isPointReferencedByAnnotation from "../utils/isPointReferencedByAnnotation";
import {
  applySegmentFlagsAfterPointRemoval,
  getAnnotationRingClosed,
} from "../utils/segmentFlags";

// Drops the consecutive coincident points of the contour and cuts (index-based
// on the RAW refs, which share the order of the resolved rings), keeps the
// per-segment flags consistent and deletes the db.points rows left orphan.
// `annotation` is the resolved one (pixel-space points), `imageSize` the base
// map image size. One transaction = one undo step.
// → { annotation: resolved annotation without the dropped points, removedCount }
export default async function removeCoincidentPointsService({
  annotation,
  imageSize,
}) {
  const unchanged = { annotation, removedCount: 0 };
  const refW = imageSize?.width;
  const refH = imageSize?.height;
  if (!annotation?.points?.length || !(refW > 0) || !(refH > 0)) {
    return unchanged;
  }

  const options = {
    epsX: COINCIDENT_POINTS_EPS * refW,
    epsY: COINCIDENT_POINTS_EPS * refH,
  };
  const mainDrop = new Set(
    getCoincidentConsecutivePointIndices(annotation.points, {
      ...options,
      closed: getAnnotationRingClosed(annotation),
    })
  );
  const cutDrops = (annotation.cuts || []).map(
    (cut) =>
      new Set(
        getCoincidentConsecutivePointIndices(cut?.points, {
          ...options,
          closed: true,
        })
      )
  );
  if (mainDrop.size === 0 && cutDrops.every((drop) => drop.size === 0)) {
    return unchanged;
  }

  const raw = await db.annotations.get(annotation.id);
  const sameShape =
    raw?.points?.length === annotation.points.length &&
    (raw.cuts || []).length === cutDrops.length &&
    (raw.cuts || []).every(
      (cut, i) =>
        (cut?.points || []).length === (annotation.cuts[i]?.points || []).length
    );
  if (!sameShape) {
    console.warn("[removeCoincidentPoints] raw annotation out of sync, skipped");
    return unchanged;
  }

  const keep = (points, drop) => (points || []).filter((_, i) => !drop.has(i));
  const newPoints = keep(raw.points, mainDrop);
  const newCuts = (raw.cuts || []).map((cut, i) => ({
    ...cut,
    points: keep(cut.points, cutDrops[i]),
  }));
  const { rootChanges, cuts } = applySegmentFlagsAfterPointRemoval({
    record: raw,
    newPoints,
    newCuts,
  });
  const updates = { points: newPoints, ...rootChanges };
  if (raw.cuts) updates.cuts = cuts;

  const droppedIds = [
    ...raw.points.filter((_, i) => mainDrop.has(i)),
    ...(raw.cuts || []).flatMap((cut, i) =>
      (cut.points || []).filter((_, j) => cutDrops[i].has(j))
    ),
  ]
    .map((p) => p?.id)
    .filter(Boolean);
  const updatedSelf = { ...raw, ...updates };
  const allAnnotations = await db.annotations.toArray();
  const orphanIds = [...new Set(droppedIds)].filter(
    (id) =>
      !allAnnotations.some((a) =>
        isPointReferencedByAnnotation(a.id === raw.id ? updatedSelf : a, id)
      )
  );

  await db.transaction("rw", db.annotations, db.points, async () => {
    await db.annotations.update(raw.id, updates);
    if (orphanIds.length > 0) await db.points.bulkDelete(orphanIds);
  });

  return {
    annotation: {
      ...annotation,
      points: keep(annotation.points, mainDrop),
      ...(annotation.cuts && {
        cuts: annotation.cuts.map((cut, i) => ({
          ...cut,
          points: keep(cut.points, cutDrops[i]),
        })),
      }),
    },
    removedCount:
      mainDrop.size + cutDrops.reduce((sum, drop) => sum + drop.size, 0),
  };
}
