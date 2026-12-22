import compareSortIndex from "./compareSortIndex.js";
import { getTagLinks } from "./tagLinks.js";
import { normalizeRankStyles } from "./businessObjectRankStyles.js";
import { DEFAULT_BUSINESS_OBJECT_TYPE_KEY } from "../data/businessObjectTypesCatalog.js";

/**
 * A business-object listing + its objects → a library (same shape as the org
 * registry Data/<org>/businessObjectsLibraries.js, read back by
 * buildBusinessObjectRowsFromLibrary), keyed by `sourceListingId`: what
 * « Ajouter aux favoris » keeps (useFavoriteBusinessObjectListings).
 *
 * Kept on the list: « Style par rang » (rankStyles). Kept per row: label, title flag, unit, code, description, color, the tag
 * links and « Décomposer par groupe » (splitByGroup). NOT kept: everything bound to the source project — template
 * links and their formulas (template ids), annotation links, reference
 * quantities. A row is therefore re-linked in another project only through
 * its tags.
 *
 * Pure module (node --test friendly): keep the imports relative with .js.
 */
export default function buildBusinessObjectsLibraryFromListing({
  listing,
  businessObjects,
}) {
  const objects = (businessObjects ?? []).filter((o) => o && !o.deletedAt);
  const ids = new Set(objects.map((o) => o.id));

  // tree order: siblings by sortIndex, parents before their children
  const childrenByParentId = new Map();
  objects.forEach((object) => {
    const key = ids.has(object.parentId) ? object.parentId : "";
    if (!childrenByParentId.has(key)) childrenByParentId.set(key, []);
    childrenByParentId.get(key).push(object);
  });
  const ordered = [];
  const visited = new Set();
  const visit = (parentKey) => {
    const siblings = [...(childrenByParentId.get(parentKey) ?? [])].sort(
      (a, b) => compareSortIndex(a.sortIndex, b.sortIndex)
    );
    siblings.forEach((object) => {
      if (visited.has(object.id)) return;
      visited.add(object.id);
      ordered.push(object);
      visit(object.id);
    });
  };
  visit("");

  const items = ordered.map((object) => {
    const tagLinks = getTagLinks(object);
    return {
      ref: object.id,
      ...(ids.has(object.parentId) ? { parentRef: object.parentId } : {}),
      label: object.label,
      ...(object.isTitle ? { isTitle: true } : {}),
      ...(object.unit ? { unit: object.unit } : {}),
      ...(object.code ? { code: object.code } : {}),
      ...(object.description ? { description: object.description } : {}),
      ...(object.color ? { color: object.color } : {}),
      ...(tagLinks.length > 0 ? { tagLinks } : {}),
      ...(object.splitByGroup ? { splitByGroup: true } : {}),
    };
  });

  // « Style par rang » of the listing
  const rankStyles = normalizeRankStyles(listing.rankStyles);

  return {
    sourceListingId: listing.id,
    name: listing.name,
    typeKey: listing.businessObjectType ?? DEFAULT_BUSINESS_OBJECT_TYPE_KEY,
    ...(rankStyles ? { rankStyles } : {}),
    items,
  };
}
