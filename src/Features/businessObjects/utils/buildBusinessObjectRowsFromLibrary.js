import buildPromptIaBusinessObjectRows from "./buildPromptIaBusinessObjectRows.js";
import { getTagLinks } from "./tagLinks.js";

/**
 * Items of a business objects library (org registry
 * Data/<org>/businessObjectsLibraries.js, or a favorite kept by
 * useFavoriteBusinessObjectListings) → db.businessObjects rows of a listing.
 *
 * Same rows as buildPromptIaBusinessObjectRows (fresh ids, parent links
 * through the refs, siblings in items order), plus what a library carries:
 * the tag links (« Configuration par tag », turned into template links by
 * syncBusinessObjectsTagLinksService once the rows are written), the row
 * color and « Décomposer par groupe » (`splitByGroup: true` — the row's
 * quantities broken down per annotation group, Features/annotationGroups; on
 * a title row, the breakdown of the rows under it, one section per group). Template links are never part of a library: template ids belong to
 * one project.
 *
 * Pure module (node --test friendly): keep the imports relative with .js.
 *
 * @param {{listing: Object, items: Array, newId: () => string}} params
 * @returns {Array<Object>} rows, in items order
 */
export default function buildBusinessObjectRowsFromLibrary({
  listing,
  items,
  newId,
}) {
  // rows without a label are dropped; a missing ref gets its own key
  const validItems = (items ?? [])
    .filter((item) => typeof item?.label === "string" && item.label.trim())
    .map((item, index) => ({
      ...item,
      ref: item.ref ?? `__row_${index}`,
      id: newId(),
    }));

  const rows = buildPromptIaBusinessObjectRows({
    listing,
    items: validItems.map((item) => ({ ...item, linkedTemplateIds: null })),
    newId,
  });

  const itemById = new Map(validItems.map((item) => [item.id, item]));
  rows.forEach((row) => {
    const item = itemById.get(row.id);
    if (typeof item.color === "string" && item.color) row.color = item.color;
    const tagLinks = row.isTitle ? [] : getTagLinks(item);
    if (tagLinks.length > 0) row.tagLinks = tagLinks;
    if (item.splitByGroup === true) row.splitByGroup = true;
  });

  return rows;
}
