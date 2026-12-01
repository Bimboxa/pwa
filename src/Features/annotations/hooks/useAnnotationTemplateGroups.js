import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

const EMPTY = [];

// Group registry of a listing (`listing.annotationTemplateGroups`,
// [{ label, orderIndex }]): the groups kept alive while they have no
// template. See buildAnnotationTemplateGroupItems.
export default function useAnnotationTemplateGroups(listingId) {
  const groups = useLiveQuery(async () => {
    if (!listingId) return EMPTY;
    const listing = await db.listings.get(listingId);
    return listing?.annotationTemplateGroups ?? EMPTY;
  }, [listingId]);

  return groups ?? EMPTY;
}
