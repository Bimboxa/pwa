import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { HOST_PART_KIND_ZONE } from "Features/hostParts/constants/hostPartConstants";
import {
  deleteHostPartRowsInTx,
  loadHostPartsContext,
} from "Features/hostParts/services/hostPartRows";
import paintHostPartService from "Features/hostParts/services/paintHostPartService";
import computePolygonZones, {
  getZoneKey,
} from "Features/hostParts/utils/computePolygonZones";

import { getPluginTemplates } from "./setPluginOutputsService";

export const PLUGIN_HOSTED_ACTION = {
  NONE: "NONE",
  ADDED: "ADDED",
  REPLACED: "REPLACED",
  REMOVED: "REMOVED",
};

const safeKey = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(value)
    ? value
    : null;

// "annotations.setHosted": a plugin sets WHICH of its templates of an
// exclusive group (`exclusiveGroup` of the template declaration, e.g. the
// reinforcement type of a calculation zone) is painted on one of its
// annotations — the same link as the one the user makes with Krto's brush
// (Features/hostParts: the annotation shares the points of its host, follows
// it and is deleted with it).
//
//   { hostId, exclusiveGroup, templateKey }   templateKey: null = none
//
// - the host must be a POLYGON annotation of one of the plugin's templates;
//   the annotation is painted on its zone (the largest one when inner lines
//   split it);
// - idempotent: nothing is written when the host already carries exactly
//   that template for the group;
// - undoable, like a click of the brush.
//
// Returns { action, annotationId }.
export default async function setPluginHostedAnnotationService({
  projectId,
  scopeId,
  pluginKey,
  params,
}) {
  const hostId = typeof params?.hostId === "string" ? params.hostId : null;
  const templateKey =
    typeof params?.templateKey === "string" ? params.templateKey : null;
  if (!projectId || !scopeId || !pluginKey || !hostId)
    throw new Error("No scope or no host");

  const { templateByKey } = await getPluginTemplates({
    projectId,
    scopeId,
    pluginKey,
  });
  const ownTemplateById = new Map(
    [...templateByKey.values()].map((t) => [t.id, t])
  );
  const template = templateKey ? templateByKey.get(templateKey) : null;
  if (templateKey && !template) throw new Error("Unknown template");
  const group = template
    ? template.brushExclusiveGroup
    : safeKey(params?.exclusiveGroup);
  if (!group) throw new Error("No exclusive group");

  const { host, model, children } = await loadHostPartsContext(hostId);
  if (!host || !model || !ownTemplateById.has(host.annotationTemplateId))
    throw new Error("Unknown host");

  const inGroup = children.filter(
    (child) =>
      ownTemplateById.get(child.annotationTemplateId)?.brushExclusiveGroup ===
      group
  );
  const removeRows = (rows) =>
    rows.length
      ? db.transaction(
          "rw",
          db.annotations,
          db.relAnnotationMappingCategory,
          () => deleteHostPartRowsInTx(rows.map((row) => row.id))
        )
      : null;

  if (!template) {
    if (!inGroup.length)
      return { action: PLUGIN_HOSTED_ACTION.NONE, annotationId: null };
    await withUndoGroup(() => removeRows(inGroup));
    return { action: PLUGIN_HOSTED_ACTION.REMOVED, annotationId: null };
  }

  if (inGroup.length === 1 && inGroup[0].annotationTemplateId === template.id)
    return { action: PLUGIN_HOSTED_ACTION.NONE, annotationId: inGroup[0].id };

  const zone = computePolygonZones(model)
    .filter((z) => z.valid)
    .sort((a, b) => b.area - a.area)[0];
  if (!zone) throw new Error("The host has no zone to paint");

  // The brush takes the place of the group's annotations of the zone itself
  // (brushExclusiveGroup); the ones left on other zones, and a paint of the
  // same template on the zone (a second click would remove it), go first.
  const onZone = (child) =>
    child.hostPart.kind === HOST_PART_KIND_ZONE &&
    getZoneKey(child.hostPart.vertexIds) === zone.key;
  const before = inGroup.filter(
    (child) => !onZone(child) || child.annotationTemplateId === template.id
  );

  let result;
  await withUndoGroup(async () => {
    await removeRows(before);
    result = await paintHostPartService({
      hostId,
      kind: HOST_PART_KIND_ZONE,
      partKey: zone.key,
      template,
    });
  });
  return {
    action: inGroup.length
      ? PLUGIN_HOSTED_ACTION.REPLACED
      : PLUGIN_HOSTED_ACTION.ADDED,
    annotationId: result?.annotationId ?? null,
  };
}
