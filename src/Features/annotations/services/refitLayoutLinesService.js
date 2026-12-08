import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";

import db from "App/db/db";

import { fitLayoutLineToAnnotation } from "../utils/fitLayoutLineToContour";

// Re-connects the layout lines ("lignes de calepinage") of the given POLYGON
// annotations to their outer contour — to be called after the contour was
// reshaped (vertex / segment move, vertex deletion). Both ends of each line
// slide along the line direction to the nearest crossing with the outer ring
// (see fitLayoutLineToContour).
//
// Works on the RAW rows: db.points are normalized vs the base map image size
// (docs/annotations/POINTS_STORAGE.md) and only the moved END rows are
// written. Call it inside the caller's `withUndoGroup` so the re-fit is
// undone together with the edit that triggered it.
export default async function refitLayoutLinesService({ annotationIds }) {
  const ids = [...new Set((annotationIds ?? []).filter(Boolean))];
  if (!ids.length) return { updated: 0 };

  const rows = (await db.annotations.bulkGet(ids)).filter(
    (row) =>
      row &&
      !row.deletedAt &&
      row.type === "POLYGON" &&
      Array.isArray(row.layoutLines) &&
      row.layoutLines.length > 0
  );
  if (!rows.length) return { updated: 0 };

  const imageSizeByBaseMapId = new Map();
  const updates = [];

  for (const row of rows) {
    if (!imageSizeByBaseMapId.has(row.baseMapId)) {
      const record = await db.baseMaps.get(row.baseMapId);
      const versions = await db.baseMapVersions
        .where("baseMapId")
        .equals(row.baseMapId)
        .toArray();
      imageSizeByBaseMapId.set(
        row.baseMapId,
        getBaseMapImageSizeFromRecord(record, versions)
      );
    }
    const imageSize = imageSizeByBaseMapId.get(row.baseMapId);
    if (!imageSize?.width || !imageSize?.height) continue;

    const refId = (ref) => ref?.pointId ?? ref?.id;
    const pointIds = [
      ...(row.points ?? []).map(refId),
      ...row.layoutLines.flatMap((l) => (l?.points ?? []).map(refId)),
    ].filter(Boolean);
    const docs = await db.points.bulkGet(pointIds);
    const docById = new Map(docs.filter(Boolean).map((d) => [d.id, d]));
    const toPx = (ref) => {
      const doc = docById.get(refId(ref));
      if (!doc) return null;
      return {
        ...ref,
        x: doc.x * imageSize.width,
        y: doc.y * imageSize.height,
      };
    };

    const contour = (row.points ?? []).map(toPx);
    if (contour.length < 3 || contour.some((p) => !p)) continue;
    const polygonPx = { type: "POLYGON", points: contour };

    for (const line of row.layoutLines) {
      const linePx = (line?.points ?? []).map(toPx);
      if (linePx.length < 2 || linePx.some((p) => !p)) continue;
      const fitted = fitLayoutLineToAnnotation(linePx, polygonPx);
      if (fitted === linePx) continue;
      fitted.forEach((p, i) => {
        if (p === linePx[i]) return;
        updates.push({
          key: refId(p),
          changes: { x: p.x / imageSize.width, y: p.y / imageSize.height },
        });
      });
    }
  }

  if (updates.length) await db.points.bulkUpdate(updates);
  return { updated: updates.length };
}
