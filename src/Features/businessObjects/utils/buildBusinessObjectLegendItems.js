import { getBusinessObjectLegendLayers } from "./buildBusinessObjectLegendIndex.js";

const FALLBACK_COLOR = "#9e9e9e";

// Legend block items (shape of legend/hooks/useLegendItems) of a business
// objects legend: one surface item per object of the legend's listing fed by
// at least one of `annotations`, in tree order, under a header carrying the
// listing name. Replaces the per-template items while a listing is the
// legend of the editor (viewers.legendListingId).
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
