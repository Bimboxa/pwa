import { getBusinessObjectLegendLayers } from "./buildBusinessObjectLegendIndex.js";

const FALLBACK_COLOR = "#9e9e9e";

// Legend block items (shape of legend/hooks/useLegendItems) of a business
// objects legend: one surface item per object of the legend's listing fed by
// at least one of `annotations`, in tree order, under a header carrying the
// listing name. Replaces the per-template items while a listing is the
// legend of the editor (viewers.legendListingId), in 2D and in 3D. An object
// linked to a part (face / edge) of a displayed annotation counts as fed.
//
// index: buildBusinessObjectLegendIndex result; annotations: the displayed
// annotations (the legend only lists what the plan shows).
export default function buildBusinessObjectLegendItems({
  index,
  annotations,
  listingName,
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

  const items = [];
  if (listingName) items.push({ type: "listingName", name: listingName });
  index.styles.forEach((style) => {
    if (!usedIds.has(style.businessObjectId)) return;
    const color = style.color || FALLBACK_COLOR;
    items.push({
      id: style.businessObjectId,
      listingName,
      type: "POLYGON",
      fillColor: color,
      strokeColor: color,
      fillType: style.fillType ?? "SOLID",
      label: style.label ?? "",
    });
  });
  return items;
}
