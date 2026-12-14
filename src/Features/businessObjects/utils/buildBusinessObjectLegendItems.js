import filterHiddenLegendItems from "../../legend/utils/filterHiddenLegendItems.js";

import { getBusinessObjectLegendLayers } from "./buildBusinessObjectLegendIndex.js";

const FALLBACK_COLOR = "#9e9e9e";
const GROUP_SEPARATOR = " › ";

// Legend block items (shape of legend/hooks/useLegendItems) of a business
// objects legend: one surface item per object of the legend's listing fed by
// at least one of `annotations`, in tree order, under a header carrying the
// listing name. Replaces the per-template items while a listing is the
// legend of the editor (viewers.legendListingId), in 2D and in 3D. An object
// linked to a part (face / edge) of a displayed annotation counts as fed.
//
// The PARENTS of the listed objects are shown too: a title (or a unit-less
// row) as a group title above its objects (`groupLabel`, nested titles joined
// in one line), a parent carrying a quantity as a row of its own.
//
// Rows carry `isBusinessObject` and `groupName` (their group title, "" at
// the root) for the capture legend editor. An object flagged
// `hiddenInLegend` is dropped — kept, tagged, with `includeHiddenInLegend`
// (capture legend editor, which filters them out of the render itself).
//
// index: buildBusinessObjectLegendIndex result; annotations: the displayed
// annotations (the legend only lists what the plan shows).
export default function buildBusinessObjectLegendItems({
  index,
  annotations,
  listingName,
  includeHiddenInLegend = false,
} = {}) {
  if (!index) return [];
  const usedIds = new Set();
  (annotations ?? []).forEach((annotation) => {
    getBusinessObjectLegendLayers(index, annotation)?.forEach((style) =>
      usedIds.add(style.businessObjectId)
    );
    // objects fed through a face / an edge of the annotation only
    index.partObjectIdsByHostId
      ?.get(annotation?.id)
      ?.forEach((objectId) => usedIds.add(objectId));
  });
  if (usedIds.size === 0) return [];

  const styleById = new Map(
    index.styles.map((style) => [style.businessObjectId, style])
  );
  const nodes =
    index.nodes ??
    index.styles.map((style) => ({
      businessObjectId: style.businessObjectId,
      label: style.label,
      parentId: null,
    }));
  const nodeById = new Map(nodes.map((node) => [node.businessObjectId, node]));

  // parents of a node, root first
  const getAncestors = (node) => {
    const ancestors = [];
    const seen = new Set([node.businessObjectId]);
    let parent = nodeById.get(node.parentId);
    while (parent && !seen.has(parent.businessObjectId)) {
      seen.add(parent.businessObjectId);
      ancestors.unshift(parent);
      parent = nodeById.get(parent.parentId);
    }
    return ancestors;
  };

  // listed: the fed objects and their parents
  const shownIds = new Set(usedIds);
  usedIds.forEach((id) => {
    const node = nodeById.get(id);
    if (node)
      getAncestors(node).forEach((a) => shownIds.add(a.businessObjectId));
  });
  // a parent with a style and a quantity is a row, the others a group title
  const isRow = (node) =>
    styleById.has(node.businessObjectId) &&
    (usedIds.has(node.businessObjectId) || !node.isHeader);

  const items = [];
  if (listingName) items.push({ type: "listingName", name: listingName });
  let currentGroup = "";
  nodes.forEach((node) => {
    if (!shownIds.has(node.businessObjectId) || !isRow(node)) return;
    const groupName = getAncestors(node)
      .filter((ancestor) => !isRow(ancestor))
      .map((ancestor) => ancestor.label)
      .filter(Boolean)
      .join(GROUP_SEPARATOR);
    if (groupName !== currentGroup) {
      if (groupName) items.push({ type: "groupLabel", name: groupName });
      else items.push({ type: "groupDivider" });
      currentGroup = groupName;
    }
    const style = styleById.get(node.businessObjectId);
    const color = style.color || FALLBACK_COLOR;
    items.push({
      id: node.businessObjectId,
      isBusinessObject: true,
      listingName,
      groupName,
      type: "POLYGON",
      fillColor: color,
      strokeColor: color,
      fillType: style.fillType ?? "SOLID",
      label: style.label ?? "",
      hiddenInLegend: Boolean(node.hiddenInLegend),
    });
  });
  return includeHiddenInLegend ? items : filterHiddenLegendItems(items);
}
