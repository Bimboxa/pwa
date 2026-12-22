import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import {
  SEGMENT_FLAG_FIELDS,
  getAnnotationRingClosed,
  getRingSegmentFlagPointIds,
  remapSegmentPointIdsAfterInsert,
} from "Features/annotations/utils/segmentFlags";

// Writes the fit computed by computeWallsLevelFit on the wall rows. Per wall,
// its `pieces` (ordered vertices with their offsets):
// - the per-vertex offsets, `annotation.points[i].offsetBottom / offsetTop`
//   (the coordinates in db.points are untouched);
// - the vertices added where the planes change (`inserted`): a ref on a new
//   db.points row (normalized) or on the point of the plane lying there
//   (`sharedId`);
// - a wall cut on a step (several pieces): the row keeps the first piece, the
//   other ones are RETURNED as new annotation rows (`newAnnotations`, created
//   by the caller through useCreateAnnotation). Two pieces share the point of
//   their cut, each ref with its own offsets; a closed ring is opened.
// The per-segment flags follow the insertions and are split between the
// pieces. A wall carrying profile lines is not cut (`skippedWallIds`).
// One transaction; the caller owns the undo group.
/**
 * @param {Array<{wallId: string, closed: boolean, pieces: Array<Array<{id,
 *   inserted, sharedId?, x, y, offsetBottom, offsetTop}>>}>} updates - x / y
 *   in px
 * @param {Object} options
 * @param {{width: number, height: number}} options.imageSize
 * @returns {Promise<{count: number, insertedCount: number, splitCount:
 *   number, touchedWallIds: string[], skippedWallIds: string[],
 *   newAnnotations: Object[]}>}
 */
export default async function applyWallsLevelFitService(
  updates,
  { imageSize } = {}
) {
  const result = {
    count: 0,
    insertedCount: 0,
    splitCount: 0,
    touchedWallIds: [],
    skippedWallIds: [],
    newAnnotations: [],
  };
  if (!updates?.length) return result;
  if (!(imageSize?.width > 0) || !(imageSize?.height > 0)) return result;

  await db.transaction("rw", [db.annotations, db.points], async () => {
    for (const { wallId, closed, pieces } of updates) {
      const row = await db.annotations.get(wallId);
      if (!row || row.deletedAt || !Array.isArray(row.points)) continue;
      if (!pieces?.length) continue;
      if (pieces.length > 1 && row.profileLines?.length) {
        result.skippedWallIds.push(wallId);
        continue;
      }

      const basePoints = row.points;
      const rowClosed = getAnnotationRingClosed(row);
      const refById = new Map(basePoints.map((ref) => [ref?.id, ref]));
      const newPointRows = [];
      const addPointRow = (id, vertex) =>
        newPointRows.push({
          id,
          x: vertex.x / imageSize.width,
          y: vertex.y / imageSize.height,
          baseMapId: row.baseMapId,
          projectId: row.projectId,
          listingId: row.listingId,
        });

      // real id of every added vertex (one per place, shared by the pieces)
      const realIdByTempId = new Map();
      const realIdOf = (vertex) => {
        if (!vertex.inserted) return vertex.id;
        if (!realIdByTempId.has(vertex.id)) {
          const id = vertex.sharedId ?? nanoid();
          if (!vertex.sharedId) addPointRow(id, vertex);
          realIdByTempId.set(vertex.id, id);
          result.insertedCount += 1;
        }
        return realIdByTempId.get(vertex.id);
      };

      const refsOfPiece = (piece) =>
        piece.map((vertex) => {
          const id = realIdOf(vertex);
          const offsets = {
            offsetBottom: vertex.offsetBottom,
            offsetTop: vertex.offsetTop,
          };
          return vertex.inserted
            ? { id, type: "square", ...offsets }
            : { ...(refById.get(id) ?? { id }), ...offsets };
        });
      const piecesRefs = pieces.map(refsOfPiece);

      // A piece coming back to its own first point (a closed ring opened on
      // one step): a twin point there, an id cannot be twice in a row.
      piecesRefs.forEach((refs, k) => {
        const lastRef = refs[refs.length - 1];
        if (refs.length < 2 || lastRef.id !== refs[0].id) return;
        const id = nanoid();
        addPointRow(id, pieces[k][pieces[k].length - 1]);
        refs[refs.length - 1] = { ...lastRef, id };
      });

      // Per-segment flags: carried on the inserted points (both halves of a
      // flagged segment stay flagged), then split between the pieces — a
      // segment belongs to the piece holding its start point.
      const isSplit = piecesRefs.length > 1;
      const workingPoints = piecesRefs.flatMap((refs, k) =>
        k === 0 ? refs : refs.slice(1)
      );
      const flagChanges = piecesRefs.map(() => ({}));
      const legacyClear = {};
      SEGMENT_FLAG_FIELDS.forEach(({ idxField, idField }) => {
        const ids = getRingSegmentFlagPointIds(
          row,
          idxField,
          idField,
          basePoints,
          { closed: rowClosed }
        );
        if (row[idxField] !== undefined) legacyClear[idxField] = undefined;
        if (ids == null || ids.length === 0) return;
        const remapped = new Set(
          remapSegmentPointIdsAfterInsert(basePoints, workingPoints, ids, {
            closed: rowClosed,
          })
        );
        piecesRefs.forEach((refs, k) => {
          const starts = isSplit ? refs.slice(0, -1) : refs;
          flagChanges[k][idField] = starts
            .map((ref) => ref.id)
            .filter((id) => remapped.has(id));
        });
      });

      if (newPointRows.length > 0) await db.points.bulkAdd(newPointRows);
      await db.annotations.update(wallId, {
        ...legacyClear,
        ...flagChanges[0],
        points: piecesRefs[0],
        ...(isSplit || !closed ? { closeLine: false } : {}),
      });
      result.count += 1;
      result.touchedWallIds.push(wallId);

      // eslint-disable-next-line no-unused-vars
      const { id, entityId, cuts, ...hostProps } = row;
      piecesRefs.slice(1).forEach((refs, k) => {
        result.newAnnotations.push({
          ...hostProps,
          ...legacyClear,
          ...flagChanges[k + 1],
          id: nanoid(),
          points: refs,
          closeLine: false,
        });
        result.splitCount += 1;
      });
    }
  });
  return result;
}
