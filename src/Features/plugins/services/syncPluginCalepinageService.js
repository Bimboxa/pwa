import { nanoid } from "nanoid";

import db from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import { LAYOUT_LINE_DEFAULTS } from "Features/annotations/utils/computeLayoutLineBars";

// Writes the layout lines ("Calepinage") Krto derived from a plugin's
// coupling rule (utils/computePluginCalepinageLines) on the annotations they
// belong to:
//
//   items: [{ annotationId, signature, imageSize: { width, height },
//             lines: [{ points: [a, b] (px), spacingCm, label, color }] }]
//
// The lines replace the annotation's `layoutLines` (their points are stored
// as normalized db.points rows, docs/annotations/POINTS_STORAGE.md; the
// points of the lines replaced are deleted) and `signature` is kept on the
// row (`pluginCalepinageSignature`) so that the same input is not written
// twice. One transaction for the whole batch.
//
// Not undoable: the lines are derived from the fields, Ctrl+Z undoes the
// field the user changed and the lines follow.
export default async function syncPluginCalepinageService({ items }) {
  const wanted = (items ?? []).filter(
    (item) =>
      item?.annotationId && item.imageSize?.width && item.imageSize?.height
  );
  if (!wanted.length) return { updated: 0 };

  const rows = await db.annotations.bulkGet(wanted.map((i) => i.annotationId));
  const newPoints = [];
  const removedPointIds = [];
  const updates = [];

  wanted.forEach((item, index) => {
    const row = rows[index];
    if (!row || row.deletedAt) return;
    if (row.pluginCalepinageSignature === item.signature) return;

    for (const line of row.layoutLines ?? []) {
      for (const ref of line?.points ?? []) {
        if (ref?.pointId) removedPointIds.push(ref.pointId);
      }
    }
    const { width, height } = item.imageSize;
    const layoutLines = item.lines.map((line, lineIndex) => ({
      ...LAYOUT_LINE_DEFAULTS,
      // user placement of the sample bars: kept across the rewrites
      ...(row.layoutLines?.[lineIndex]?.samplePosition != null && {
        samplePosition: row.layoutLines[lineIndex].samplePosition,
      }),
      points: line.points.map((p) => {
        const id = nanoid();
        newPoints.push({
          id,
          x: p.x / width,
          y: p.y / height,
          projectId: row.projectId,
          baseMapId: row.baseMapId,
          listingId: row.listingId,
        });
        return { pointId: id, type: "square" };
      }),
      densityMode: "SPACING",
      // centimeters
      densityValue: line.spacingCm,
      showDensityInLabel: true,
      label: line.label ?? "",
      ...(line.color && { color: line.color }),
    }));
    updates.push({
      id: row.id,
      changes: { layoutLines, pluginCalepinageSignature: item.signature },
    });
  });

  if (!updates.length) return { updated: 0 };

  await withoutUndo(() =>
    db.transaction("rw", db.points, db.annotations, async () => {
      if (removedPointIds.length) await db.points.bulkDelete(removedPointIds);
      if (newPoints.length) await db.points.bulkAdd(newPoints);
      for (const { id, changes } of updates) {
        await db.annotations.update(id, changes);
      }
    })
  );
  return { updated: updates.length };
}
