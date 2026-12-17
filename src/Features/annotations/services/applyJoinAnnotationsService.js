import { nanoid } from "@reduxjs/toolkit";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";
import { POINT_REF_FIELDS } from "Features/mapEditor/services/duplicateAndMovePoint";
import reflowOpeningsForHost from "Features/mapEditor/services/reflowOpeningsForHostService";
import computeOpeningAnchorRemap from "Features/annotations/utils/computeOpeningAnchorRemap";
import { remapPointIds } from "Features/annotations/utils/remapAnnotationRefs";
import softDeleteOrphanPoints from "Features/annotations/services/softDeleteOrphanPoints";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import {
  SEGMENT_FLAG_FIELDS,
  getRingSegmentFlagPointIds,
} from "Features/annotations/utils/segmentFlags";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

// Persist the result of computeJoinAnnotationEnds ("Joindre") — the end moves
// AND the merges (« Fusionner si possible ») — as ONE batch: reads up-front,
// every row built in memory, a single Dexie transaction with bulk writes, a
// single undo step and a single triggerAnnotationsUpdate dispatch.
//
// `moves` is [{ annotationId, pointId, x, y }] and `merges` is [{ keepId,
// keepEndPointId, dropId, dropEndPointId, junction, attachAtStart,
// reverseDropped }], both in PIXELS; `annotations` are the RESOLVED
// annotations of the base map (used to detect point rows shared with other
// annotations and to read the resolved point order).
//
// Moves — the end vertex goes to its new position. A vertex shared with
// another annotation is FORKED first (fresh db.points row on this annotation
// only, every ref it holds rewritten, the neighbours keep the original point).
//
// Merges — two walls become ONE polyline:
//   - the survivor's end vertex is moved onto the junction (forked when
//     shared);
//   - the absorbed wall's refs (minus its own end vertex, reversed when needed)
//     are appended / prepended to the survivor's refs — db.points rows are
//     REUSED, never copied (see docs/annotations/POINTS_STORAGE.md);
//   - the absorbed wall's segment flags are remapped onto the merged chain,
//     its glued openings are re-hosted on the survivor, its other rels are
//     deleted (same cascade as useDeleteAnnotations) and the row itself is
//     soft-deleted.
//
// Coordinates are written NORMALIZED vs the base map image size; rotation
// metadata of a reshaped annotation is baked in and cleared.
//
// `pendingRecords` ({ points, annotations, rels }, rows built in memory and
// NOT yet in the db — hover « Ligne auto »): annotations created by the same
// batch. Their rows are added first, inside the same transaction, so a new
// annotation and the joins it triggers land as one write (their resolved
// version must be in `annotations`). A pending annotation absorbed by a merge
// is never written (its point rows are: the survivor reuses them). The result
// carries `pendingWritten`: false when nothing was joined — the caller then
// writes the pending rows itself.

const toRef = ({ x, y, ...ref }) => ref; // eslint-disable-line no-unused-vars

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const REL_TABLES = [
  ["relAnnotationOpenings", "openingAnnotationId"],
  ["relAnnotationSubtractions", "sourceAnnotationId"],
  ["relAnnotationSubtractions", "targetAnnotationId"],
  ["relAnnotationMeshCells", "parentAnnotationId"],
  ["relAnnotationMeshCells", "meshCellAnnotationId"],
  ["relsZoneAnnotation", "annotationId"],
  ["relsBusinessObjectAnnotation", "annotationId"],
  ["relsWorkPackageAnnotation", "annotationId"],
  ["relsPhaseAnnotation", "annotationId"],
];

export default async function applyJoinAnnotationsService({
  moves = [],
  merges = [],
  annotations,
  meterByPx,
  dispatch,
  pendingRecords = null,
}) {
  const none = {
    ok: true,
    movedCount: 0,
    mergedCount: 0,
    pendingWritten: false,
  };
  if (!moves?.length && !merges?.length) return none;

  const resolvedById = new Map((annotations || []).map((a) => [a.id, a]));

  // pointId → number of annotations referencing it (contour + cuts).
  const refCount = new Map();
  for (const a of annotations || []) {
    const ids = new Set();
    a.points?.forEach((p) => p?.id && ids.add(p.id));
    a.cuts?.forEach((cut) =>
      cut?.points?.forEach((p) => p?.id && ids.add(p.id))
    );
    ids.forEach((id) => refCount.set(id, (refCount.get(id) || 0) + 1));
  }

  // --- Reads -------------------------------------------------------------

  const dropIds = [...new Set(merges.map((m) => m.dropId))];
  const involvedIds = [
    ...new Set([
      ...moves.map((m) => m.annotationId),
      ...merges.flatMap((m) => [m.keepId, m.dropId]),
    ]),
  ].filter(Boolean);
  const baseMapId = involvedIds
    .map((id) => resolvedById.get(id)?.baseMapId)
    .find(Boolean);
  if (!baseMapId) return none;

  const [baseMapRecord, versions, rows, hostOpeningRels] = await Promise.all([
    db.baseMaps.get(baseMapId),
    db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray(),
    db.annotations.bulkGet(involvedIds),
    db.relAnnotationOpenings
      .where("hostAnnotationId")
      .anyOf(involvedIds)
      .toArray(),
  ]);
  const imageSize = getBaseMapImageSizeFromRecord(baseMapRecord, versions);
  if (!imageSize?.width || !imageSize?.height) return none;

  // Working copies: `row` is mutated as the batch is built, `changes` is what
  // gets written.
  const work = new Map();
  rows.forEach((row) => {
    if (row && !row.deletedAt)
      work.set(row.id, { row: { ...row }, changes: {}, merged: false });
  });
  const pendingAnnotations = pendingRecords?.annotations ?? [];
  const pendingIds = new Set(pendingAnnotations.map((row) => row.id));
  pendingAnnotations.forEach((row) => {
    if (!work.has(row.id))
      work.set(row.id, { row: { ...row }, changes: {}, merged: false });
  });

  // Point rows of the shared end vertices (forked below).
  const forkSourceIds = [
    ...new Set(
      [
        ...moves.map((m) => m.pointId),
        ...merges.map((m) => m.keepEndPointId),
      ].filter((id) => id && (refCount.get(id) || 0) > 1)
    ),
  ];
  const forkSourceById = new Map(
    (forkSourceIds.length ? await db.points.bulkGet(forkSourceIds) : [])
      .filter(Boolean)
      .map((p) => [p.id, p])
  );

  // Rels + listings of the absorbed walls.
  const relIdsToDelete = new Map(); // table → Set(relId)
  const relIdsByDropId = new Map(); // dropId → [[table, relId]]
  const listingById = new Map();
  if (dropIds.length) {
    const relRows = await Promise.all(
      REL_TABLES.map(([table, field]) =>
        db[table].where(field).anyOf(dropIds).toArray()
      )
    );
    REL_TABLES.forEach(([table, field], k) => {
      for (const rel of relRows[k]) {
        if (rel.deletedAt) continue;
        const list = relIdsByDropId.get(rel[field]) || [];
        list.push([table, rel.id]);
        relIdsByDropId.set(rel[field], list);
      }
    });
    const listingIds = [
      ...new Set(
        dropIds
          .map((id) => work.get(id)?.row)
          .filter((row) => row?.listingId && !row.isBaseMapAnnotation)
          .map((row) => row.listingId)
      ),
    ];
    (listingIds.length ? await db.listings.bulkGet(listingIds) : []).forEach(
      (listing) =>
        listing &&
        listingById.set(listing.id, { listing, sortedAnnotationIds: null })
    );
  }

  // --- In-memory batch ---------------------------------------------------

  const pointUpdates = new Map(); // pointId → { x, y } normalized
  const pointAdds = [];
  const openingRelById = new Map(
    hostOpeningRels
      .filter((r) => !r.deletedAt)
      .map((r) => [r.id, { rel: { ...r }, changes: {} }])
  );
  const droppedIds = new Set();
  const survivorIds = new Set();
  const movedAnnotationIds = new Set();
  const movedPointIds = new Set();
  const orphanCandidateIds = new Set();

  const normalize = ({ x, y }) => ({
    x: x / imageSize.width,
    y: y / imageSize.height,
  });

  const patch = (w, changes) => {
    Object.assign(w.row, changes);
    Object.assign(w.changes, changes);
  };

  // Moves the vertex `pointId` of annotation `w` to `pos` (pixels). Returns
  // the id of the moved vertex (a fresh one when the vertex was shared), or
  // null when it cannot be moved.
  const moveVertex = (w, pointId, pos) => {
    if (!Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return null;
    let movedId = pointId;
    if ((refCount.get(pointId) || 0) > 1) {
      const source = forkSourceById.get(pointId);
      if (!source) return null;
      movedId = nanoid();
      pointAdds.push({ ...source, id: movedId, ...normalize(pos) });
      const pointIdMap = { [pointId]: movedId };
      const remapped = { ...w.row };
      remapPointIds(remapped, pointIdMap);
      const changes = {};
      for (const field of POINT_REF_FIELDS) {
        if (w.row[field] !== undefined) changes[field] = remapped[field];
      }
      patch(w, changes);
      // Openings glued on this host anchor on point IDS — follow the id swap.
      for (const entry of openingRelById.values()) {
        if (entry.rel.hostAnnotationId !== w.row.id) continue;
        const relChanges = computeOpeningAnchorRemap(entry.rel, pointIdMap);
        if (!relChanges) continue;
        Object.assign(entry.rel, relChanges);
        Object.assign(entry.changes, relChanges);
      }
    } else {
      pointUpdates.set(pointId, normalize(pos));
    }
    if (w.row.rotation || w.row.rotationCenter)
      patch(w, { rotation: 0, rotationCenter: null });
    movedPointIds.add(movedId);
    return movedId;
  };

  // Current point refs of a wall: the resolved order (orphans filtered, no
  // inline x/y) until a merge rewrote them.
  const getRefs = (w) =>
    w.merged
      ? w.row.points
      : (resolvedById.get(w.row.id)?.points || [])
          .filter((p) => p?.id)
          .map(toRef);

  // Merges first: the moves touch disjoint ends, never an absorbed wall.
  let mergedCount = 0;
  for (const merge of merges) {
    const { keepId, dropId, dropEndPointId, attachAtStart, reverseDropped } =
      merge;
    const keepW = work.get(keepId);
    const dropW = work.get(dropId);
    if (!keepW || !dropW || keepId === dropId) continue;
    if (droppedIds.has(keepId) || droppedIds.has(dropId)) continue;

    // 1. Survivor end vertex → junction.
    const keepRefsBefore = getRefs(keepW);
    const keepEndPointId = moveVertex(
      keepW,
      merge.keepEndPointId,
      merge.junction
    );
    if (!keepEndPointId) continue;
    const keepRaw = keepW.row;
    const dropRow = dropW.row;

    // 2. Merged refs.
    const keepRefs = keepRefsBefore.map((p) =>
      p.id === merge.keepEndPointId ? { ...p, id: keepEndPointId } : p
    );
    let dropRefs = getRefs(dropW).filter((p) => p.id !== dropEndPointId);
    if (reverseDropped) dropRefs = [...dropRefs].reverse();
    const chained = attachAtStart
      ? [...dropRefs, ...keepRefs]
      : [...keepRefs, ...dropRefs];
    const points = chained.filter(
      (p, k) => k === 0 || p.id !== chained[k - 1].id
    );

    // 3. Segment flags — survivor ids stay valid; absorbed ids are remapped by
    // unordered vertex pair onto the merged chain (the absorbed end vertex is
    // now the survivor's end vertex).
    const startIdByPair = new Map();
    for (let k = 0; k < points.length - 1; k++) {
      startIdByPair.set(pairKey(points[k].id, points[k + 1].id), points[k].id);
    }
    const substitute = (id) => (id === dropEndPointId ? keepEndPointId : id);
    const dropRawIds = (dropRow.points || []).map((p) => p?.id).filter(Boolean);
    const dropSegmentByStartId = new Map();
    for (let k = 0; k < dropRawIds.length - 1; k++) {
      dropSegmentByStartId.set(dropRawIds[k], [
        dropRawIds[k],
        dropRawIds[k + 1],
      ]);
    }
    const flagChanges = {};
    for (const { idxField, idField } of SEGMENT_FLAG_FIELDS) {
      const keepIds =
        getRingSegmentFlagPointIds(keepRaw, idxField, idField, keepRaw.points, {
          closed: false,
        }) || [];
      const dropIds_ =
        getRingSegmentFlagPointIds(dropRow, idxField, idField, dropRow.points, {
          closed: false,
        }) || [];
      const remappedDrop = dropIds_
        .map((id) => {
          const seg = dropSegmentByStartId.get(id);
          if (!seg) return null;
          return (
            startIdByPair.get(
              pairKey(substitute(seg[0]), substitute(seg[1]))
            ) ?? null
          );
        })
        .filter(Boolean);
      const hasAny =
        keepRaw[idField] !== undefined ||
        keepRaw[idxField] !== undefined ||
        dropIds_.length > 0;
      if (!hasAny) continue;
      flagChanges[idField] = [...new Set([...keepIds, ...remappedDrop])];
      if (keepRaw[idxField] !== undefined) flagChanges[idxField] = undefined;
    }

    // 4. Cuts.
    const cutChanges = dropRow.cuts?.length
      ? { cuts: [...(keepRaw.cuts || []), ...dropRow.cuts] }
      : {};

    patch(keepW, { points, ...flagChanges, ...cutChanges });
    keepW.merged = true;

    // 5. Glued openings of the absorbed wall are re-hosted on the survivor.
    const anchorMap = { [dropEndPointId]: keepEndPointId };
    for (const entry of openingRelById.values()) {
      if (entry.rel.hostAnnotationId !== dropId) continue;
      const relChanges = {
        hostAnnotationId: keepId,
        ...(computeOpeningAnchorRemap(entry.rel, anchorMap) || {}),
      };
      Object.assign(entry.rel, relChanges);
      Object.assign(entry.changes, relChanges);
    }

    // 6. Other rels of the absorbed wall go with it.
    for (const [table, relId] of relIdsByDropId.get(dropId) || []) {
      const ids = relIdsToDelete.get(table) || new Set();
      ids.add(relId);
      relIdsToDelete.set(table, ids);
    }

    // 7. Listing order.
    const listingEntry = listingById.get(dropRow.listingId);
    if (listingEntry && !dropRow.isBaseMapAnnotation) {
      const current =
        listingEntry.sortedAnnotationIds ??
        listingEntry.listing.sortedAnnotationIds;
      if (current?.includes(dropId))
        listingEntry.sortedAnnotationIds = current.filter(
          (id) => id !== dropId
        );
    }

    droppedIds.add(dropId);
    survivorIds.add(keepId);
    orphanCandidateIds.add(dropEndPointId);
    mergedCount += 1;
  }

  let movedCount = 0;
  for (const move of moves) {
    const w = work.get(move.annotationId);
    if (!w || !move.pointId || droppedIds.has(move.annotationId)) continue;
    if (!moveVertex(w, move.pointId, move)) continue;
    movedAnnotationIds.add(move.annotationId);
    movedCount += 1;
  }

  if (movedCount === 0 && mergedCount === 0) return none;

  // --- One transaction, one undo step -------------------------------------

  // The pending rows are added as they stand after the batch (`w.row`); the
  // existing ones are updated.
  const annotationUpdates = [...work.values()]
    .filter(
      (w) =>
        !pendingIds.has(w.row.id) &&
        !droppedIds.has(w.row.id) &&
        Object.keys(w.changes).length > 0
    )
    .map((w) => ({ key: w.row.id, changes: w.changes }));
  const pendingAnnotationAdds = pendingAnnotations
    .filter((row) => !droppedIds.has(row.id))
    .map((row) => work.get(row.id).row);
  const pendingPointAdds = (pendingRecords?.points ?? []).map((point) => {
    const moved = pointUpdates.get(point.id);
    if (!moved) return point;
    pointUpdates.delete(point.id);
    return { ...point, ...moved };
  });
  const pendingRelAdds = (pendingRecords?.rels ?? []).filter(
    (rel) => !droppedIds.has(rel.annotationId)
  );
  const existingDroppedIds = [...droppedIds].filter(
    (id) => !pendingIds.has(id)
  );
  const pointUpdateList = [...pointUpdates].map(([key, changes]) => ({
    key,
    changes,
  }));
  const openingRelUpdates = [...openingRelById.values()]
    .filter((e) => Object.keys(e.changes).length > 0)
    .map((e) => ({ key: e.rel.id, changes: e.changes }));
  const listingUpdates = [...listingById.values()]
    .filter((e) => e.sortedAnnotationIds)
    .map((e) => ({
      key: e.listing.id,
      changes: { sortedAnnotationIds: e.sortedAnnotationIds },
    }));

  await withUndoGroup(() =>
    db.transaction(
      "rw",
      [
        db.annotations,
        db.points,
        db.listings,
        db.relAnnotationMappingCategory,
        ...new Set(REL_TABLES.map(([table]) => db[table])),
      ],
      async () => {
        if (pendingPointAdds.length) await db.points.bulkAdd(pendingPointAdds);
        if (pendingAnnotationAdds.length)
          await db.annotations.bulkAdd(pendingAnnotationAdds);
        if (pendingRelAdds.length)
          await db.relAnnotationMappingCategory.bulkAdd(pendingRelAdds);
        if (pointAdds.length) await db.points.bulkAdd(pointAdds);
        if (pointUpdateList.length) await db.points.bulkUpdate(pointUpdateList);
        if (annotationUpdates.length)
          await db.annotations.bulkUpdate(annotationUpdates);
        if (openingRelUpdates.length)
          await db.relAnnotationOpenings.bulkUpdate(openingRelUpdates);
        for (const [table, ids] of relIdsToDelete) {
          await db[table].bulkDelete([...ids]);
        }
        if (listingUpdates.length) await db.listings.bulkUpdate(listingUpdates);
        if (existingDroppedIds.length)
          await db.annotations.bulkDelete(existingDroppedIds);

        // Best-effort: the absorbed end vertices are now unreferenced (unless
        // another annotation shares them).
        if (orphanCandidateIds.size) {
          try {
            await softDeleteOrphanPoints({
              baseMapIds: [baseMapId],
              candidatePointIds: orphanCandidateIds,
            });
          } catch (e) {
            console.error("[joinAnnotations] orphan point cleanup failed", e);
          }
        }
      }
    )
  );

  dispatch?.(triggerAnnotationsUpdate());

  // « Soustraire au contact »: the reshaped annotations are re-tested.
  if (movedAnnotationIds.size)
    requestSubtractOnContactSync([...movedAnnotationIds]);

  // Glued openings follow their host: the re-hosted ones (survivors) and the
  // ones anchored on a moved vertex.
  const projectId = involvedIds
    .map((id) => resolvedById.get(id)?.projectId || work.get(id)?.row.projectId)
    .find(Boolean);
  if (projectId && Number.isFinite(meterByPx) && meterByPx > 0) {
    try {
      await reflowOpeningsForHost({
        hostIds: [...survivorIds],
        movedPointIds: [...movedPointIds],
        projectId,
        imageSize,
        meterByPx,
      });
    } catch (e) {
      console.error("[openings] reflow failed", e);
    }
  }

  return {
    ok: true,
    movedCount,
    mergedCount,
    pendingWritten: Boolean(pendingRecords),
    droppedIds: [...droppedIds],
  };
}
