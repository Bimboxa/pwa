import db, { withSystemWrite } from "App/db/db";

// Saves the group registry of a listing (`listing.annotationTemplateGroups`,
// [{ label, orderIndex }]) when it actually changes.
//
// The registry is what keeps a group alive (and positioned) while it has no
// template. Like the listing / scope order, it is shared display metadata:
// written as a system write so a non-owner of the listing can organize its
// templates too.
export default async function writeAnnotationTemplateGroups(listing, groups) {
  if (!listing?.id) return;
  const next = (groups ?? []).map(({ label, orderIndex }) => ({
    label,
    orderIndex: orderIndex ?? null,
  }));
  const previous = listing.annotationTemplateGroups ?? [];
  if (JSON.stringify(previous) === JSON.stringify(next)) return;

  await withSystemWrite(() =>
    db.listings.update(listing.id, { annotationTemplateGroups: next })
  );
}
