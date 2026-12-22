import { withUndoGroup } from "App/db/undoManager";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import commitWrapperTransform from "Features/mapEditor/services/commitWrapperTransform";
import reflowOpeningsForHost from "Features/mapEditor/services/reflowOpeningsForHostService";
import refitLayoutLinesService from "Features/annotations/services/refitLayoutLinesService";
import { resyncBaseMapLinksForAnnotationIds } from "Features/baseMapLinks/services/resyncBaseMapLinkPlacementsService";

import db from "App/db/db";
import moveMeshPaintsWithBboxHostService from "Features/meshPaint/services/moveMeshPaintsWithBboxHostService";
import { touchMeshPaintsSyncedAt } from "Features/meshPaint/services/applyMeshPaintsResyncService";
import { roundOffsetZ } from "Features/annotationMesh3d/utils/mesh3dFrame";

import getTransformPointUpdates from "../utils/getTransformPointUpdates";
import getFreeTextMoveUpdates from "../utils/getFreeTextMoveUpdates";
import getObject3DTransformUpdates from "../utils/getObject3DTransformUpdates";
import isHostPartAnnotation from "Features/hostParts/utils/isHostPartAnnotation";
import {
  isFreeTextType,
  isObject3DType,
  isPointHolderType,
  isSinglePointType,
} from "../utils/transform2dTypes";

// Write of a 2D « Déplacer » / « Tourner »: the pixel-frame twin of
// commitAnnotationsTransformFrom3d. The new point positions land in db.points
// (normalized) through the wrapper machinery (commitWrapperTransform —
// shared-external points forked, isMesh3d meshes and painted parts carried,
// single transaction); the openings glued on the moved walls follow. The
// whole commit is ONE undo step.
//
// FREE_TEXT annotations carry no db.points: a MOVE translates their inline
// targetPoint / labelPoint (getFreeTextMoveUpdates) in the same undo group.
// A ROTATE never carries them (refused at grab time).
//
// OBJECT_3D annotations (imported GLB, bbox + rotation) carry no db.points
// either: MOVE and ROTATE rewrite their placement fields
// (getObject3DTransformUpdates) and their painted parts follow
// (moveMeshPaintsWithBboxHostService), same undo group.
//
// POINT annotations hold ONE db.points row (`annotation.point`): a MOVE
// translates that row in place (normalized), same undo group. A ROTATE never
// carries them (refused at grab time).
//
// transform: see getTransformPointUpdates. A MOVE may also carry each
// annotation by its OWN translation (align commands):
//   { kind: "MOVE", deltaPxByAnnotationId: Map<annotationId, {x, y}> }
// Everything is still written in one commit (one transaction per storage
// family, one openings reflow, one annotations update dispatch). The
// annotations missing from the map are left in place. The caller must not
// carry, in the same commit, two annotations sharing a point with different
// translations (see getAlignMoveBatches).
// A shared MOVE may also carry a vertical shift `deltaZ` (m, move taken on
// the elevation view — PopperBaseMapTracePreview): the point holders climb
// by it (offsetZ, isMesh3d snapshot, painted parts), same undo group — same
// writes as a snapped 3D drop (commitAnnotationsTransformFrom3d).
//
// pointIds (MOVE of a sub-selection — selected vertices / segments / opening
// of the single carried annotation): only those points are written, the
// rest of the annotation stays in place. The annotation is deformed, so the
// write follows the vertex-edit rules (rotation metadata baked and reset,
// layout lines refitted, openings glued on the moved points reflowed).
export default async function commitAnnotationsTransform2d({
  annotationIds,
  pointIds,
  allAnnotations,
  transform,
  imageSize,
  meterByPx,
  projectId,
  dispatch,
}) {
  if (!imageSize) return;
  const deltaPxById =
    transform.kind === "MOVE" ? transform.deltaPxByAnnotationId : null;
  // An annotation painted on a part of a host (Features/hostParts) never
  // moves on its own: it shares the points of its host and follows it.
  const carried = (allAnnotations ?? []).filter(
    (a) =>
      annotationIds.includes(a.id) &&
      !isHostPartAnnotation(a) &&
      (!deltaPxById || deltaPxById.has(a.id))
  );
  if (!carried.length) return;
  const deltaZ =
    transform.kind === "MOVE" && !deltaPxById
      ? Number(transform.deltaZ) || 0
      : 0;

  // Updates of `annotations` (Map), computed in one go for a shared
  // transform, annotation by annotation for a per-annotation MOVE.
  const collectUpdates = (annotations, getUpdates) => {
    if (!deltaPxById) return getUpdates(annotations, transform);
    const merged = new Map();
    for (const annotation of annotations) {
      const updates = getUpdates([annotation], {
        kind: "MOVE",
        deltaPx: deltaPxById.get(annotation.id),
      });
      updates.forEach((value, key) => {
        if (!merged.has(key)) merged.set(key, value);
      });
    }
    return merged;
  };

  const pointHolders = carried.filter((a) => isPointHolderType(a.type));
  const pointHolderIds = pointHolders.map((a) => a.id);
  const restrictedPointIds =
    transform.kind === "MOVE" && pointIds?.length ? new Set(pointIds) : null;
  const pointUpdates = collectUpdates(pointHolders, (annotations, t) =>
    getTransformPointUpdates({ annotations, transform: t })
  );
  if (restrictedPointIds) {
    for (const id of [...pointUpdates.keys()]) {
      if (!restrictedPointIds.has(id)) pointUpdates.delete(id);
    }
  }
  const freeTextUpdates =
    transform.kind === "MOVE"
      ? collectUpdates(
          carried.filter((a) => isFreeTextType(a.type)),
          (annotations, t) =>
            getFreeTextMoveUpdates({
              annotations,
              deltaPx: t.deltaPx,
              imageSize,
            })
        )
      : new Map();
  const object3ds = carried.filter((a) => isObject3DType(a.type));
  const object3dUpdates = collectUpdates(object3ds, (annotations, t) =>
    getObject3DTransformUpdates({ annotations, transform: t, imageSize })
  );
  // pointId → translation (px) of the POINT annotations.
  const singlePointDeltas = new Map();
  if (
    transform.kind === "MOVE" &&
    imageSize.width > 0 &&
    imageSize.height > 0
  ) {
    for (const a of carried) {
      if (!isSinglePointType(a.type) || !a.point?.id) continue;
      const deltaPx = deltaPxById ? deltaPxById.get(a.id) : transform.deltaPx;
      if (deltaPx && !singlePointDeltas.has(a.point.id)) {
        singlePointDeltas.set(a.point.id, deltaPx);
      }
    }
  }
  if (
    !pointUpdates.size &&
    !freeTextUpdates.size &&
    !object3dUpdates.size &&
    !singlePointDeltas.size
  ) {
    return;
  }

  await withUndoGroup(async () => {
    if (pointUpdates.size) {
      const { refreshedMeshPaintIds } = await commitWrapperTransform({
        selectedAnnotationIds: pointHolderIds,
        allAnnotations,
        pointUpdates,
        imageSize,
        rotationDelta: null,
        wrapperBbox: null,
        // (a restricted move deforms the annotation: its rotation centre
        // does not follow)
        moveDelta:
          transform.kind === "MOVE" && !restrictedPointIds
            ? (transform.deltaPx ?? null)
            : null,
        moveDeltaByAnnotationId: deltaPxById ?? null,
        // An arbitrary user-picked pivot breaks the single-center model of
        // rotation / rotationCenter — bake the rotation into the points and
        // reset the metadata (same rule as the 3D tool and vertex edits).
        clearRotation:
          transform.kind === "ROTATE" || Boolean(restrictedPointIds),
        paintDeltaZ: deltaZ,
      });
      if (restrictedPointIds) {
        await refitLayoutLinesService({ annotationIds: pointHolderIds });
      }

      if (deltaZ) {
        await Promise.all(
          pointHolders.map((ann) =>
            db.annotations.update(ann.id, {
              offsetZ: roundOffsetZ((Number(ann.offsetZ) || 0) + deltaZ),
              // isMesh3d: the snapshot of the original geometry climbs with
              // the mesh.
              ...(ann.mesh3dSource?.fields
                ? {
                    "mesh3dSource.fields.offsetZ": roundOffsetZ(
                      (Number(ann.mesh3dSource.fields.offsetZ) || 0) + deltaZ
                    ),
                  }
                : {}),
            })
          )
        );
        // The offsetZ write re-stamped the hosts after their paints were
        // synced: keep the moved paints out of « à vérifier ».
        if (refreshedMeshPaintIds?.length) {
          await touchMeshPaintsSyncedAt({ ids: refreshedMeshPaintIds });
        }
      }
    }

    if (singlePointDeltas.size) {
      await db.transaction("rw", db.points, async () => {
        const rows = await db.points.bulkGet([...singlePointDeltas.keys()]);
        await Promise.all(
          rows.filter(Boolean).map((row) => {
            const deltaPx = singlePointDeltas.get(row.id);
            return db.points.update(row.id, {
              x: row.x + deltaPx.x / imageSize.width,
              y: row.y + deltaPx.y / imageSize.height,
            });
          })
        );
      });
    }

    if (freeTextUpdates.size) {
      await db.transaction("rw", db.annotations, async () => {
        await Promise.all(
          [...freeTextUpdates].map(([id, updates]) =>
            db.annotations.update(id, updates)
          )
        );
      });
    }

    if (object3dUpdates.size) {
      const metrics =
        meterByPx > 0
          ? {
              imageWidth: imageSize.width,
              imageHeight: imageSize.height,
              meterByPx,
            }
          : null;
      await db.transaction("rw", db.annotations, db.meshPaints, async () => {
        for (const [id, { fields, affine }] of object3dUpdates) {
          await db.annotations.update(id, fields);
          await moveMeshPaintsWithBboxHostService({
            hostId: id,
            host: object3ds.find((a) => a.id === id),
            affine,
            imageSize,
            metrics,
          });
        }
      });
    }

    if (meterByPx > 0 && projectId && pointHolderIds.length) {
      try {
        await reflowOpeningsForHost({
          hostIds: pointHolderIds,
          movedPointIds: restrictedPointIds ? [...restrictedPointIds] : [],
          projectId,
          imageSize,
          meterByPx,
        });
      } catch (err) {
        console.error("[annotationTransform] openings reflow failed", err);
      }
    }
  });

  dispatch(triggerAnnotationsUpdate());
  // Moved BASE_MAP_LINK marks re-pose the elevations they drive.
  await resyncBaseMapLinksForAnnotationIds({ annotationIds, dispatch });
}
