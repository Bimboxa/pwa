import db from "App/db/db";

import getNextAutoNumberLabel from "../utils/getNextAutoNumberLabel";

// Resolves the listing + the labels of its live annotations. Returns null
// when the listing does not auto-number its annotations.
async function loadListingLabelsAsync(listingId) {
  if (!listingId) return null;
  const listing = await db.listings.get(listingId);
  if (!listing?.autoNumberAnnotations) return null;
  const rows = await db.annotations
    .where("listingId")
    .equals(listingId)
    .toArray();
  const labels = rows.filter((r) => !r.deletedAt).map((r) => r.label);
  return { numbering: listing, labels };
}

// Same for an annotation template ("Nommage des annotations"): the counter
// runs over every live annotation of the template, all base maps included.
async function loadTemplateLabelsAsync(annotationTemplateId) {
  if (!annotationTemplateId) return null;
  const template = await db.annotationTemplates.get(annotationTemplateId);
  if (!template?.autoNumberAnnotations) return null;
  const rows = await db.annotations
    .where("annotationTemplateId")
    .equals(annotationTemplateId)
    .toArray();
  const labels = rows.filter((r) => !r.deletedAt).map((r) => r.label);
  return { numbering: template, labels };
}

/**
 * Next auto-numbered label for one annotation, or null when neither its
 * template nor its listing auto-numbers. The template naming wins over the
 * listing option. Must be awaited OUTSIDE a Dexie transaction (it reads
 * db.annotationTemplates / db.listings / db.annotations on its own).
 */
export default async function getNextAutoNumberLabelAsync({
  listingId,
  annotationTemplateId,
} = {}) {
  const entry =
    (await loadTemplateLabelsAsync(annotationTemplateId)) ??
    (await loadListingLabelsAsync(listingId));
  if (!entry) return null;
  return getNextAutoNumberLabel(entry.numbering, entry.labels);
}

/**
 * Batch variant: one allocator per write batch (clone / duplicate). The
 * numbering source + labels are read once per template / listing, then every
 * call hands out the next number so the copies of a batch are numbered
 * sequentially (a batch may mix several templates).
 */
export function createAutoNumberLabelAllocator() {
  const byTemplateId = new Map();
  const byListingId = new Map();

  async function getEntry(cache, id, load) {
    if (!id) return null;
    if (!cache.has(id)) cache.set(id, await load(id));
    return cache.get(id);
  }

  return async ({ listingId, annotationTemplateId } = {}) => {
    const entry =
      (await getEntry(
        byTemplateId,
        annotationTemplateId,
        loadTemplateLabelsAsync
      )) ?? (await getEntry(byListingId, listingId, loadListingLabelsAsync));
    if (!entry) return null;
    const label = getNextAutoNumberLabel(entry.numbering, entry.labels);
    entry.labels.push(label);
    return label;
  };
}
