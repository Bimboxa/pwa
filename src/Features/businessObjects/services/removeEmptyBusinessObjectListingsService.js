import db from "App/db/db";

import { DEFAULT_BUSINESS_OBJECT_TYPE_KEY } from "../data/businessObjectTypesCatalog";

/**
 * Soft-deletes the business-object listings of a scope that hold NO object,
 * for the given types — the seed listing a Krto gets with its module
 * (« Quantités », « DPGF »…) is dead weight once an import brings a listing
 * of the same type. A listing with at least one object is never touched.
 *
 * @param {Object} params
 * @param {string} params.scopeId
 * @param {Iterable<string>} params.typeKeys - business object types concerned
 * @param {Iterable<string>} [params.keepIds] - listings to keep whatever they
 *   hold (the ones just created)
 * @returns {Promise<Array<{id: string, name: string}>>} the listings removed
 */
export default async function removeEmptyBusinessObjectListingsService({
  scopeId,
  typeKeys,
  keepIds = [],
}) {
  const types = new Set(typeKeys ?? []);
  const kept = new Set(keepIds);
  if (!scopeId || types.size === 0) return [];

  const candidates = (
    await db.listings.where("scopeId").equals(scopeId).toArray()
  ).filter(
    (l) =>
      !l.deletedAt &&
      l.entityModelKey === "businessObject" &&
      !kept.has(l.id) &&
      // listings created before the types existed are STANDARD
      types.has(l.businessObjectType ?? DEFAULT_BUSINESS_OBJECT_TYPE_KEY)
  );

  const removed = [];
  for (const listing of candidates) {
    const objects = (
      await db.businessObjects.where("listingId").equals(listing.id).toArray()
    ).filter((o) => !o.deletedAt);
    if (objects.length > 0) continue;
    await db.listings.delete(listing.id);
    removed.push({ id: listing.id, name: listing.name });
  }
  return removed;
}
