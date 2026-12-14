import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { MESH_PAINT_SYNC_STATES } from "Features/meshPaint/constants/meshPaintConstants";
import findMeshPaintMatches from "Features/meshPaint/utils/findMeshPaintMatches";

import {
  PART_LINK_MODE,
  isAnnotationFeedingBusinessObject,
  planBusinessObjectPartToggle,
} from "../utils/businessObjectPartLinks";

const isLive = (row) => row && !row.deletedAt;

// The object's own part links of a base map a click may match: live, same
// scope, not provisional (split copies awaiting their first re-sync).
export async function getBusinessObjectPartLinkRows({
  businessObjectId,
  baseMapId,
  scopeId,
}) {
  const rows = await db.meshPaints
    .where("baseMapId")
    .equals(baseMapId)
    .toArray();
  return rows.filter(
    (row) =>
      isLive(row) &&
      row.businessObjectId === businessObjectId &&
      (row.scopeId ?? null) === (scopeId ?? null) &&
      !row.sync?.provisional
  );
}

// Does the host feed the object as a whole (rel of the pair, or linked
// template without exclusion)? Read from Dexie.
export async function getHostFeedsBusinessObject({ host, businessObject }) {
  if (!host || !businessObject) return false;
  const rels = await db.relsBusinessObjectAnnotation
    .where("annotationId")
    .equals(host.id)
    .toArray();
  const relAnnotationIdSet = new Set(
    rels
      .filter(
        (rel) => isLive(rel) && rel.businessObjectId === businessObject.id
      )
      .map((rel) => rel.annotationId)
  );
  return isAnnotationFeedingBusinessObject({
    annotation: host,
    businessObject,
    relAnnotationIdSet,
  });
}

/**
 * Commit of one click of the link brush ("Lien par partie", see
 * utils/businessObjectPartLinks): links the picked facet side / edge of an
 * annotation's 3D object to the business object — INCLUDE: the part feeds
 * it, EXCLUDE: the part is taken out of an annotation that feeds it — or
 * toggles / replaces the object's link already there. One undo step.
 *
 * Unlike a template paint, a part can be linked to SEVERAL objects: only the
 * object's own rows are matched.
 *
 * @param {Object} params
 * @param {{partType, hostAnnotationId, baseMapId, geometry, geomHash?}} params.candidate
 *   geometry in the STORED form (meshPaintFrame).
 * @param {string} params.businessObjectId
 * @param {"INCLUDE"|"EXCLUDE"} params.mode
 * @param {{imageWidth, imageHeight, meterByPx}} params.metrics frame metrics
 *   of candidate.baseMapId.
 * @returns {Promise<{action: "ADDED"|"REMOVED"|"REPLACED"|null, id, reason?}>}
 */
export default async function toggleBusinessObjectPartLinkService({
  candidate,
  businessObjectId,
  mode,
  metrics,
  projectId,
  scopeId,
  ensure = false,
}) {
  const refuse = (reason) => ({ action: null, id: null, reason });

  if (!candidate?.hostAnnotationId || !candidate?.baseMapId)
    return refuse("NO_CANDIDATE");
  if (!candidate.geometry) return refuse("NO_GEOMETRY");
  // Without the frame metrics no match can be found: a re-click would stack
  // a duplicate instead of removing the link.
  if (!metrics) return refuse("NO_METRICS");

  const [businessObject, host] = await Promise.all([
    db.businessObjects.get(businessObjectId),
    db.annotations.get(candidate.hostAnnotationId),
  ]);
  if (!isLive(businessObject)) return refuse("OBJECT_DELETED");
  if (!isLive(host)) return refuse("HOST_DELETED");

  const linkMode =
    mode === PART_LINK_MODE.EXCLUDE
      ? PART_LINK_MODE.EXCLUDE
      : PART_LINK_MODE.INCLUDE;

  const rows = await getBusinessObjectPartLinkRows({
    businessObjectId,
    baseMapId: candidate.baseMapId,
    scopeId,
  });
  const matches = rows.length
    ? findMeshPaintMatches({ candidate, rows, metrics })
    : [];
  const hostFeedsObject = await getHostFeedsBusinessObject({
    host,
    businessObject,
  });

  const { action, deleteIds, add, reason } = planBusinessObjectPartToggle({
    matches,
    mode: linkMode,
    hostFeedsObject,
    ensure,
  });
  if (!action) return refuse(reason);

  const now = new Date().toISOString();
  const row = add
    ? {
        id: nanoid(),
        projectId: projectId ?? host.projectId ?? null,
        scopeId: scopeId ?? null,
        listingId: businessObject.listingId,
        annotationTemplateId: null,
        businessObjectId: businessObject.id,
        linkMode,
        hostAnnotationId: candidate.hostAnnotationId,
        baseMapId: candidate.baseMapId,
        partType: candidate.partType,
        geometry: candidate.geometry,
        paintedAt: now,
        sync: {
          state: MESH_PAINT_SYNC_STATES.OK,
          geomHash: candidate.geomHash ?? null,
          syncedAt: now,
        },
      }
    : null;

  await withUndoGroup(() =>
    db.transaction("rw", db.meshPaints, async () => {
      if (deleteIds.length > 0) await db.meshPaints.bulkDelete(deleteIds);
      if (row) await db.meshPaints.add(row);
    })
  );

  return { action, id: row?.id ?? null };
}
