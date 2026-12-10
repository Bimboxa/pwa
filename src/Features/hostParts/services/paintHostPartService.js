import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";
import getNextAutoNumberLabelAsync from "Features/annotations/services/getNextAutoNumberLabelAsync";
import getAnnotationBandConfig from "Features/annotations/utils/getAnnotationBandConfig";
import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import getTemplateDefaultLineType from "Features/mapEditor/utils/getTemplateDefaultLineType";

import {
  buildMappingRels,
  deleteHostPartRowsInTx,
  loadHostPartsContext,
} from "./hostPartRows";
import {
  HOST_PART_AUTO_GEN_KIND,
  HOST_PART_KIND_ZONE,
} from "../constants/hostPartConstants";
import {
  buildSegmentFields,
  buildZoneFields,
} from "../utils/buildHostPartFields";
import computePolygonZones, { getZoneKey } from "../utils/computePolygonZones";
import getHostSegmentOutwardOrientation from "../utils/getHostSegmentOutwardOrientation";
import getPolygonSegments, { getSegmentKey } from "../utils/getPolygonSegments";

export const PAINT_HOST_PART_ACTION = {
  ADDED: "ADDED",
  REPLACED: "REPLACED",
  REMOVED: "REMOVED",
};

export const PAINT_HOST_PART_ERROR = {
  NO_HOST: "NO_HOST",
  NO_PART: "NO_PART",
  UNSTABLE_ZONE: "UNSTABLE_ZONE",
};

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

const getChildPartKey = (child) =>
  child.hostPart.kind === HOST_PART_KIND_ZONE
    ? `Z:${getZoneKey(child.hostPart.vertexIds)}`
    : `S:${getSegmentKey(child.hostPart.startPointId, child.hostPart.endPointId)}`;

/**
 * Click of the 2D brush on a PART of a POLYGON host (« Partie » mode, see
 * ../README.md): paints the zone / the segment with the armed template.
 *
 *   - bare part: an annotation of the template is created on it — sharing
 *     the point refs of the host, tagged `autoCreatedFrom` / `autoGenKind` /
 *     `hostPart`, on the layer of the host;
 *   - part already painted with the SAME template: that paint is removed
 *     (whatever `replace`);
 *   - painted with ANOTHER template: the new annotation is stacked on the
 *     part, or takes the place of the others when `replace` is true. A
 *     template with a `brushExclusiveGroup` always takes the place of the
 *     annotations of the templates of the same group.
 * One undo step either way.
 *
 * `partKey` = the `key` of the zone (computePolygonZones) or of the segment
 * (getPolygonSegments) picked in the editor: the part is re-read here from
 * Dexie, in normalized coordinates.
 *
 * Returns { action, annotationId? } ; throws an error carrying a
 * PAINT_HOST_PART_ERROR `code`.
 */
export default async function paintHostPartService({
  hostId,
  kind,
  partKey,
  template,
  replace = false,
}) {
  const { host, model, children } = await loadHostPartsContext(hostId);
  if (!host || !model) throw fail(PAINT_HOST_PART_ERROR.NO_HOST);

  let fields;
  let segment = null;
  if (kind === HOST_PART_KIND_ZONE) {
    const zones = computePolygonZones(model);
    const zone = zones.find((z) => z.key === partKey);
    if (!zone) {
      throw fail(
        zones.some((z) => !z.valid)
          ? PAINT_HOST_PART_ERROR.UNSTABLE_ZONE
          : PAINT_HOST_PART_ERROR.NO_PART
      );
    }
    fields = buildZoneFields(zone);
  } else {
    segment = getPolygonSegments(model).find((s) => s.key === partKey);
    if (!segment) throw fail(PAINT_HOST_PART_ERROR.NO_PART);
    fields = buildSegmentFields(segment);
  }

  const prefix = kind === HOST_PART_KIND_ZONE ? "Z" : "S";
  const onPart = children.filter(
    (child) => getChildPartKey(child) === `${prefix}:${partKey}`
  );
  const onPartSameTemplate = onPart.filter(
    (child) => child.annotationTemplateId === template.id
  );
  const sameTemplate = onPartSameTemplate.length > 0;
  // `brushExclusiveGroup` of the template: one annotation of the group at
  // most on a part — the others of the group go, whatever `replace`.
  let onPartSameGroup = [];
  if (template.brushExclusiveGroup && !sameTemplate && !replace) {
    const templates = await db.annotationTemplates.bulkGet([
      ...new Set(onPart.map((c) => c.annotationTemplateId).filter(Boolean)),
    ]);
    const groupTemplateIds = new Set(
      templates
        .filter(
          (t) => t && t.brushExclusiveGroup === template.brushExclusiveGroup
        )
        .map((t) => t.id)
    );
    onPartSameGroup = onPart.filter((child) =>
      groupTemplateIds.has(child.annotationTemplateId)
    );
  }
  // same template: only its own paint goes; else the others go on replace
  const removed = sameTemplate
    ? onPartSameTemplate
    : replace
      ? onPart
      : onPartSameGroup;

  const props = getNewAnnotationPropsFromAnnotationTemplate(template);
  const id = nanoid();
  const row = {
    ...props,
    annotationTemplateProps: { label: template.label },
    id,
    projectId: host.projectId,
    baseMapId: host.baseMapId,
    listingId: template.listingId ?? host.listingId,
    type:
      kind === HOST_PART_KIND_ZONE
        ? "POLYGON"
        : // SEGMENT: a band when the template's default tool draws one
          props.type === "STRIP"
          ? "STRIP"
          : getTemplateDefaultLineType(template),
    ...fields,
    autoCreatedFrom: host.id,
    autoGenKind: HOST_PART_AUTO_GEN_KIND,
  };
  if (host.layerId) row.layerId = host.layerId;
  if (kind !== HOST_PART_KIND_ZONE) row.closeLine = false;
  // « Orienter vers l'extérieur » of the template: the band is stored on the
  // side away from the material of its host (outside the contour, inside an
  // opening). Read time (resolveSupportSymbols) only knows outer loops and
  // falls back on this value when the surfaces around do not settle it.
  if (row.type === "STRIP" && getAnnotationBandConfig(template).outward) {
    const orientation = getHostSegmentOutwardOrientation(segment, model);
    if (orientation) row.stripOrientation = orientation;
  }
  // « Nommage des annotations » of the template / « Numérotation
  // automatique » of the listing: the painted part takes the next number
  // (read outside the transaction).
  if (!sameTemplate) {
    const autoLabel = await getNextAutoNumberLabelAsync({
      listingId: row.listingId,
      annotationTemplateId: template.id,
    });
    if (autoLabel) row.label = autoLabel;
  }

  await withUndoGroup(() =>
    db.transaction(
      "rw",
      db.annotations,
      db.relAnnotationMappingCategory,
      async () => {
        await deleteHostPartRowsInTx(removed.map((child) => child.id));
        if (sameTemplate) return;
        await db.annotations.add(row);
        const rels = buildMappingRels({
          annotationId: id,
          projectId: host.projectId,
          template,
        });
        if (rels.length) await db.relAnnotationMappingCategory.bulkAdd(rels);
      }
    )
  );

  if (sameTemplate) return { action: PAINT_HOST_PART_ACTION.REMOVED };
  return {
    action: removed.length
      ? PAINT_HOST_PART_ACTION.REPLACED
      : PAINT_HOST_PART_ACTION.ADDED,
    annotationId: id,
  };
}
