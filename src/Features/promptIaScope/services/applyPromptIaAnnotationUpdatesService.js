import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

/**
 * Corrections an AI answer makes to annotations ALREADY in the Krto
 * (`annotationUpdates` of a continued listing): the fields are written on the
 * row, nothing is created. One undo step for the whole answer.
 *
 * An update is applied only to a live annotation of the listing it is given
 * in; the others are counted in `errors`.
 *
 * @param {Object} params
 * @param {Array<{id: string, name: string, annotationUpdates?: Array<{id: string, changes: Object}>}>} params.listings
 * @param {string[]} params.errors - filled with the warnings
 * @returns {Promise<number>} annotations updated
 */
export default async function applyPromptIaAnnotationUpdatesService({
  listings,
  errors,
}) {
  const entries = (listings ?? []).flatMap((listing) =>
    (listing.annotationUpdates ?? []).map((update) => ({ listing, update }))
  );
  if (entries.length === 0) return 0;

  const rows = await db.annotations.bulkGet(entries.map((e) => e.update.id));
  const writes = [];
  const unknownByListing = new Map();
  entries.forEach(({ listing, update }, index) => {
    const row = rows[index];
    if (!row || row.deletedAt || row.listingId !== listing.id) {
      unknownByListing.set(
        listing.name,
        (unknownByListing.get(listing.name) ?? 0) + 1
      );
      return;
    }
    // only what actually changes
    const changes = Object.fromEntries(
      Object.entries(update.changes).filter(
        ([key, value]) => row[key] !== value
      )
    );
    if (Object.keys(changes).length > 0)
      writes.push({ key: update.id, changes });
  });
  for (const [name, count] of unknownByListing)
    errors.push(
      `Liste « ${name} » : ${count} correction(s) ignorée(s) (annotation introuvable dans cette liste).`
    );
  if (writes.length === 0) return 0;

  await withUndoGroup(() => db.annotations.bulkUpdate(writes));
  return writes.length;
}
