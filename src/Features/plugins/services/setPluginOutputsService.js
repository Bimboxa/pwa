import { nanoid } from "nanoid";

import db from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import fitLayoutLineToContour from "Features/annotations/utils/fitLayoutLineToContour";
import { LAYOUT_LINE_DEFAULTS } from "Features/annotations/utils/computeLayoutLineBars";

import sanitizePluginOutputs from "../utils/sanitizePluginOutputs";

const MIN_POINTS = { POLYGON: 3, POLYLINE: 2, POINT: 1 };

// Rows of the scope's listings owned by the plugin, with their templates.
export async function getPluginTemplates({ projectId, scopeId, pluginKey }) {
  const listings = (
    await db.listings.where("projectId").equals(projectId).toArray()
  ).filter(
    (l) => !l.deletedAt && l.scopeId === scopeId && l.pluginKey === pluginKey
  );
  const listingIds = listings.map((l) => l.id);
  if (!listingIds.length) return { listingIds, templateByKey: new Map() };
  const templates = (
    await db.annotationTemplates.where("listingId").anyOf(listingIds).toArray()
  ).filter((t) => !t.deletedAt && t.pluginKey === pluginKey);
  return {
    listingIds,
    templateByKey: new Map(templates.map((t) => [t.pluginTemplateKey, t])),
  };
}

// Live annotations the plugin wrote for a group (every group when null).
export async function getPluginOutputs({
  projectId,
  scopeId,
  pluginKey,
  group = null,
}) {
  if (!projectId || !scopeId || !pluginKey) return [];
  const { listingIds } = await getPluginTemplates({
    projectId,
    scopeId,
    pluginKey,
  });
  if (!listingIds.length) return [];
  return (
    await db.annotations.where("listingId").anyOf(listingIds).toArray()
  ).filter(
    (a) =>
      !a.deletedAt &&
      a.pluginOutput?.pluginKey === pluginKey &&
      (!group || a.pluginOutput.group === group)
  );
}

// "annotations.setOutputs": the annotations a plugin draws in the scope as
// the result of one of its computations. Each call carries the WHOLE set of
// a group and replaces what the plugin wrote before for that group:
//  - an output unchanged since the last call is left alone (so the user's
//    own retouches survive a relaunch that changes nothing for it);
//  - a changed one is deleted and drawn again; one no longer listed is
//    deleted;
//  - only templates of the plugin's own listings can be used.
//
// Coordinates come in METERS in the base map frame; they are stored as
// normalized db.points rows (docs/annotations/POINTS_STORAGE.md).
//
// `baseMaps`: the scope's resolved base maps (useBaseMaps), for their scale
// and image size. Not undoable, like the results: an output is derived data,
// the plugin's procedure is what the user relaunches or deletes.
export default async function setPluginOutputsService({
  projectId,
  scopeId,
  pluginKey,
  baseMaps,
  params,
}) {
  const { group, annotations: outputs } = sanitizePluginOutputs(params);
  if (!projectId || !scopeId || !pluginKey || !group)
    throw new Error("No scope or no output group");

  const { templateByKey } = await getPluginTemplates({
    projectId,
    scopeId,
    pluginKey,
  });
  const existing = await getPluginOutputs({
    projectId,
    scopeId,
    pluginKey,
    group,
  });
  const existingByKey = new Map(existing.map((a) => [a.pluginOutput.key, a]));
  const baseMapById = new Map((baseMaps ?? []).map((b) => [b.id, b]));

  const keptIds = new Set();
  const newPoints = [];
  const newAnnotations = [];
  let skipped = 0;

  for (const output of outputs) {
    const template = templateByKey.get(output.templateKey);
    const baseMap = baseMapById.get(output.baseMapId);
    const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
    const meterByPx = baseMap?.meterByPx;
    if (
      !template ||
      !imageSize?.width ||
      !imageSize?.height ||
      !(meterByPx > 0) ||
      output.points.length < (MIN_POINTS[template.type] ?? Infinity)
    ) {
      skipped += 1;
      continue;
    }

    const signature = JSON.stringify(output);
    const previous = existingByKey.get(output.key);
    if (previous && previous.pluginOutput.signature === signature) {
      keptIds.add(previous.id);
      continue;
    }

    const listingId = template.listingId;
    const toRef = (p) => {
      const id = nanoid();
      newPoints.push({
        id,
        x: p.x / meterByPx / imageSize.width,
        y: p.y / meterByPx / imageSize.height,
        projectId,
        baseMapId: baseMap.id,
        listingId,
      });
      return id;
    };

    const row = {
      ...getNewAnnotationPropsFromAnnotationTemplate(template),
      id: nanoid(),
      projectId,
      baseMapId: baseMap.id,
      listingId,
      annotationTemplateId: template.id,
      type: template.type,
      pluginOutput: { pluginKey, group, key: output.key, signature },
    };
    if (output.label) row.label = output.label;

    if (template.type === "POINT") {
      row.point = { id: toRef(output.points[0]) };
    } else {
      row.points = output.points.map((p) => ({ id: toRef(p) }));
      if (template.type === "POLYLINE") row.closeLine = false;
    }

    if (template.type === "POLYGON" && output.layoutLines.length) {
      row.layoutLines = output.layoutLines.map((line) => ({
        ...LAYOUT_LINE_DEFAULTS,
        // both ends connected to the outer contour (same unit as the
        // contour: meters in the base map frame)
        points: fitLayoutLineToContour({
          points: line.points,
          outerRing: output.points,
        }).map((p) => ({ pointId: toRef(p), type: "square" })),
        densityMode: "SPACING",
        // centimeters
        densityValue: Math.round(line.spacing * 1000) / 10,
        showDensityInLabel: true,
        label: line.label ?? "",
        ...(line.color && { color: line.color }),
      }));
    }

    newAnnotations.push(row);
  }

  const removedIds = existing
    .filter((a) => !keptIds.has(a.id))
    .map((a) => a.id);

  if (removedIds.length || newAnnotations.length) {
    await withoutUndo(() =>
      db.transaction("rw", db.points, db.annotations, async () => {
        if (removedIds.length) await db.annotations.bulkDelete(removedIds);
        if (newPoints.length) await db.points.bulkAdd(newPoints);
        if (newAnnotations.length) await db.annotations.bulkAdd(newAnnotations);
      })
    );
  }

  return {
    created: newAnnotations.length,
    removed: removedIds.length,
    kept: keptIds.size,
    skipped,
  };
}
