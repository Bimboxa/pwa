import {
  COMPONENT_ITEM_TYPE_POLYGON,
  COMPONENT_ITEM_TYPE_POLYLINE,
  COMPONENT_ITEM_TYPE_STRIP,
} from "../constants/componentConstants";
import { isPolygonComponentTemplate } from "./isComponentTemplate";

// A surface template (its drawingShape, or its type for a legacy template).
export function isSurfaceItemTemplate(template) {
  const shape = template?.drawingShape;
  if (shape === "POLYGON" || shape === "SURFACE_2D") return true;
  return !shape && template?.type === "POLYGON";
}

// Annotation type generated for an item: a surface for a surface template,
// else its own `type`, else a band when the template draws bands by default,
// else a line.
export function getComponentItemType(item, template) {
  if (isSurfaceItemTemplate(template)) return COMPONENT_ITEM_TYPE_POLYGON;
  if (
    item?.type === COMPONENT_ITEM_TYPE_STRIP ||
    item?.type === COMPONENT_ITEM_TYPE_POLYLINE
  )
    return item.type;
  return String(template?.defaultTool ?? "").startsWith("STRIP")
    ? COMPONENT_ITEM_TYPE_STRIP
    : COMPONENT_ITEM_TYPE_POLYLINE;
}

/**
 * Items of a component template, resolved against the template rows:
 *
 *   [{ annotationTemplateId, template, type, stripOrientation,
 *      onExterior, onInterior, inOpenings, enabledByDefault, enabled }]
 *
 * `onExterior` / `onInterior` (line items) and `inOpenings` (surface items)
 * only matter for a component drawn as a surface; a surface item of a
 * component drawn as a line is dropped.
 *
 * `enabledMap` = `componentItemsEnabled` of a source annotation (or of the
 * draft being drawn): its entries win over the defaults of the template.
 * Items whose template is missing / deleted are dropped, duplicates too.
 */
export default function getComponentItems(
  componentTemplate,
  templateById,
  enabledMap
) {
  const isPolygonComponent = isPolygonComponentTemplate(componentTemplate);
  const items = [];
  const seen = new Set();
  for (const item of componentTemplate?.componentItems ?? []) {
    const id = item?.annotationTemplateId;
    if (!id || seen.has(id) || id === componentTemplate.id) continue;
    const template = templateById?.get
      ? templateById.get(id)
      : templateById?.[id];
    if (!template || template.deletedAt) continue;
    const type = getComponentItemType(item, template);
    if (type === COMPONENT_ITEM_TYPE_POLYGON && !isPolygonComponent) continue;
    seen.add(id);
    const enabledByDefault = item.enabled !== false;
    const override = enabledMap?.[id];
    items.push({
      annotationTemplateId: id,
      template,
      type,
      // side of a band item relative to the band of the component (line) /
      // to the surface (surface component)
      stripOrientation: item.stripOrientation === -1 ? -1 : 1,
      onExterior: item.onExterior !== false,
      onInterior: item.onInterior === true,
      inOpenings: item.inOpenings === true,
      enabledByDefault,
      enabled: typeof override === "boolean" ? override : enabledByDefault,
    });
  }
  return items;
}
