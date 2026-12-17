import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";
import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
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
 * `partKeys` (optional, segments — edge scope of the brush): every part ONE
 * click covers, the clicked one FIRST. The clicked part decides, like
 * « Peindre tout » of the 3D brush: painted with the same template → the
 * paints of that template are removed from all of them; else every part not
 * yet painted with the template is painted (each with the rule above). All
 * rows are built in memory and written in ONE transaction.
 *
 * Returns { action, annotationId?, annotationIds } ; throws an error
 * carrying a PAINT_HOST_PART_ERROR `code`.
 */
export default async function paintHostPartService({
  hostId,
  kind,
  partKey,
  partKeys = null,
  template,
  replace = false,
}) {
  const { host, model, children } = await loadHostPartsContext(hostId);
  if (!host || !model) throw fail(PAINT_HOST_PART_ERROR.NO_HOST);

  const keys = [...new Set(partKeys?.length ? partKeys : [partKey])];
  const isZone = kind === HOST_PART_KIND_ZONE;
  const zones = isZone ? computePolygonZones(model) : [];
  const segments = isZone ? [] : getPolygonSegments(model);
  const prefix = isZone ? "Z" : "S";

  // the parts of the click, the clicked one first (the others are skipped
  // when gone)
  const parts = [];
  keys.forEach((key, index) => {
    let fields;
    let segment = null;
    if (isZone) {
      const zone = zones.find((z) => z.key === key);
      if (!zone) {
        if (index > 0) return;
        throw fail(
          zones.some((z) => !z.valid)
            ? PAINT_HOST_PART_ERROR.UNSTABLE_ZONE
            : PAINT_HOST_PART_ERROR.NO_PART
        );
      }
      fields = buildZoneFields(zone);
    } else {
      segment = segments.find((s) => s.key === key);
      if (!segment) {
        if (index > 0) return;
        throw fail(PAINT_HOST_PART_ERROR.NO_PART);
      }
      fields = buildSegmentFields(segment);
    }
    const onPart = children.filter(
      (child) => getChildPartKey(child) === `${prefix}:${key}`
    );
    const onPartSameTemplate = onPart.filter(
      (child) => child.annotationTemplateId === template.id
    );
    parts.push({ fields, segment, onPart, onPartSameTemplate });
  });

  // the clicked part decides: remove the paints of the template, or paint
  const sameTemplate = parts[0].onPartSameTemplate.length > 0;

  // `brushExclusiveGroup` of the template: one annotation of the group at
  // most on a part — the others of the group go, whatever `replace`.
  let groupTemplateIds = null;
  if (template.brushExclusiveGroup && !sameTemplate && !replace) {
    const templates = await db.annotationTemplates.bulkGet([
      ...new Set(
        parts
          .flatMap((part) => part.onPart)
          .map((c) => c.annotationTemplateId)
          .filter(Boolean)
      ),
    ]);
    groupTemplateIds = new Set(
      templates
        .filter(
          (t) => t && t.brushExclusiveGroup === template.brushExclusiveGroup
        )
        .map((t) => t.id)
    );
  }

  const props = getNewAnnotationPropsFromAnnotationTemplate(template);
  const allocateAutoLabel = createAutoNumberLabelAllocator();
  const removed = [];
  const rows = [];
  for (const part of parts) {
    if (sameTemplate) {
      removed.push(...part.onPartSameTemplate);
      continue;
    }
    // already painted with the template: left alone
    if (part.onPartSameTemplate.length) continue;
    // the others go on replace, the ones of the exclusive group always
    removed.push(
      ...(replace
        ? part.onPart
        : groupTemplateIds
          ? part.onPart.filter((child) =>
              groupTemplateIds.has(child.annotationTemplateId)
            )
          : [])
    );

    const row = {
      ...props,
      annotationTemplateProps: { label: template.label },
      id: nanoid(),
      projectId: host.projectId,
      baseMapId: host.baseMapId,
      listingId: template.listingId ?? host.listingId,
      type: isZone
        ? "POLYGON"
        : // SEGMENT: a band when the template's default tool draws one
          props.type === "STRIP"
          ? "STRIP"
          : getTemplateDefaultLineType(template),
      ...part.fields,
      autoCreatedFrom: host.id,
      autoGenKind: HOST_PART_AUTO_GEN_KIND,
    };
    if (host.layerId) row.layerId = host.layerId;
    if (!isZone) row.closeLine = false;
    // « Orienter vers l'extérieur » of the template: the band is stored on
    // the side away from the material of its host (outside the contour,
    // inside an opening). Read time (resolveSupportSymbols) only knows outer
    // loops and falls back on this value when the surfaces around do not
    // settle it.
    if (row.type === "STRIP" && getAnnotationBandConfig(template).outward) {
      const orientation = getHostSegmentOutwardOrientation(part.segment, model);
      if (orientation) row.stripOrientation = orientation;
    }
    // « Nommage des annotations » of the template / « Numérotation
    // automatique » of the listing: the painted part takes the next number
    // (read outside the transaction).
    const autoLabel = await allocateAutoLabel({
      listingId: row.listingId,
      annotationTemplateId: template.id,
    });
    if (autoLabel) row.label = autoLabel;
    rows.push(row);
  }

  const rels = rows.flatMap((row) =>
    buildMappingRels({
      annotationId: row.id,
      projectId: host.projectId,
      template,
    })
  );

  await withUndoGroup(() =>
    db.transaction(
      "rw",
      db.annotations,
      db.relAnnotationMappingCategory,
      async () => {
        await deleteHostPartRowsInTx([
          ...new Set(removed.map((child) => child.id)),
        ]);
        if (rows.length) await db.annotations.bulkAdd(rows);
        if (rels.length) await db.relAnnotationMappingCategory.bulkAdd(rels);
      }
    )
  );

  if (sameTemplate) return { action: PAINT_HOST_PART_ACTION.REMOVED };
  return {
    action: removed.length
      ? PAINT_HOST_PART_ACTION.REPLACED
      : PAINT_HOST_PART_ACTION.ADDED,
    annotationId: rows[0]?.id,
    annotationIds: rows.map((row) => row.id),
  };
}
