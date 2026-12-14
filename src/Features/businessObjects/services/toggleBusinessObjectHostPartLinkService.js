import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { MESH_PAINT_SYNC_STATES } from "Features/meshPaint/constants/meshPaintConstants";
import { loadHostPartsContext } from "Features/hostParts/services/hostPartRows";

import {
  PART_LINK_MODE,
  planBusinessObjectPartToggle,
} from "../utils/businessObjectPartLinks";
import {
  buildHostPartLinkFields,
  findHostPart,
  findHostPartLinkMatches,
  indexHostParts,
} from "../utils/businessObjectHostPartLinks";
import {
  getBusinessObjectPartLinkRows,
  getHostFeedsBusinessObject,
} from "./toggleBusinessObjectPartLinkService";

/**
 * Commit of one click of the link brush in the 2D editor ("Lien par partie",
 * see utils/businessObjectHostPartLinks): links the zone / segment of a flat
 * POLYGON to the business object — INCLUDE: the part feeds it, EXCLUDE: the
 * part is taken out of an annotation that feeds it — or toggles / replaces
 * the object's link already on that part. One undo step.
 *
 * @param {Object} params
 * @param {string} params.hostId the polygon.
 * @param {"ZONE"|"SEGMENT"} params.kind
 * @param {string} params.partKey getZoneKey / getSegmentKey of the part.
 * @param {string} params.businessObjectId
 * @param {"INCLUDE"|"EXCLUDE"} params.mode
 * @returns {Promise<{action: "ADDED"|"REMOVED"|"REPLACED"|null, id, reason?}>}
 */
export default async function toggleBusinessObjectHostPartLinkService({
  hostId,
  kind,
  partKey,
  businessObjectId,
  mode,
  projectId,
  scopeId,
  ensure = false,
}) {
  const refuse = (reason) => ({ action: null, id: null, reason });
  if (!hostId || !partKey) return refuse("NO_CANDIDATE");

  const [businessObject, { host, model }] = await Promise.all([
    db.businessObjects.get(businessObjectId),
    loadHostPartsContext(hostId),
  ]);
  if (!businessObject || businessObject.deletedAt)
    return refuse("OBJECT_DELETED");
  if (!host || !model || !host.baseMapId) return refuse("HOST_DELETED");

  const index = indexHostParts(model);
  const found = findHostPart(index, { kind, key: partKey });
  if (!found) return refuse("NO_PART");
  const part = found.zone ?? found.segment;

  const linkMode =
    mode === PART_LINK_MODE.EXCLUDE
      ? PART_LINK_MODE.EXCLUDE
      : PART_LINK_MODE.INCLUDE;

  const rows = await getBusinessObjectPartLinkRows({
    businessObjectId,
    baseMapId: host.baseMapId,
    scopeId,
  });
  const matches = findHostPartLinkMatches(
    rows,
    { hostAnnotationId: host.id, kind, key: partKey },
    index
  );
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
        hostAnnotationId: host.id,
        baseMapId: host.baseMapId,
        ...buildHostPartLinkFields({
          kind,
          part,
          z: Number(host.offsetZ) || 0,
        }),
        paintedAt: now,
        sync: {
          state: MESH_PAINT_SYNC_STATES.OK,
          geomHash: null,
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
