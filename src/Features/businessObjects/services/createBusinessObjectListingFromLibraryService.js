import { nanoid } from "nanoid";

import db from "App/db/db";

import createBusinessObjectListingService from "./createBusinessObjectListingService";
import createBusinessObjectsFromPromptIaService from "./createBusinessObjectsFromPromptIaService";
import syncBusinessObjectsTagLinksService from "./syncBusinessObjectsTagLinksService";
import buildBusinessObjectRowsFromLibrary from "../utils/buildBusinessObjectRowsFromLibrary";
import { normalizeRankStyles } from "../utils/businessObjectRankStyles";
import {
  DEFAULT_BUSINESS_OBJECT_TYPE_KEY,
  getBusinessObjectType,
} from "../data/businessObjectTypesCatalog";

// Annotation templates of a scope, read from the db: the templates of its
// own listings and of the listings linked from another scope
// (db.relsScopeListing). Business-object listings hold location templates
// only, without tags: harmless for the tag lookup.
async function getScopeAnnotationTemplates(scopeId) {
  const [ownListings, rels] = await Promise.all([
    db.listings.where("scopeId").equals(scopeId).toArray(),
    db.relsScopeListing.where("scopeId").equals(scopeId).toArray(),
  ]);
  const listingIds = [
    ...new Set([
      ...ownListings.filter((l) => !l.deletedAt).map((l) => l.id),
      ...rels.filter((r) => !r.deletedAt).map((r) => r.listingId),
    ]),
  ];
  if (listingIds.length === 0) return [];
  const templates = await db.annotationTemplates
    .where("listingId")
    .anyOf(listingIds)
    .toArray();
  return templates.filter((t) => !t.deletedAt);
}

// Creates a business-object listing from a library — an org library
// (appConfig.businessObjectsLibraries) or a favorite, same shape: the listing
// (with the library's « Style par rang »), its rows, then the tag links of
// the rows applied once against the annotation templates of the scope (same
// rule as « Mettre à jour les liens »). Plain service so the Krto creation
// flow (configuration.businessObjects.libraryKeys) can call it outside a
// hook. `annotationTemplates`: the templates of the scope when the caller
// already holds them; absent => read from the db.
// The caller dispatches the redux ticks.
// => {listing, count, linkedCount} — rows created, template links added.
export default async function createBusinessObjectListingFromLibraryService({
  projectId,
  scopeId,
  library,
  name,
  canLocateBusinessObjects,
  annotationTemplates,
  appConfig,
} = {}) {
  const typeKey = library?.typeKey ?? DEFAULT_BUSINESS_OBJECT_TYPE_KEY;
  const listing = await createBusinessObjectListingService({
    projectId,
    scopeId,
    name: name || library?.name,
    typeKey,
    canLocateBusinessObjects,
    // « Style par rang » of the library, written with the listing
    rankStyles: normalizeRankStyles(library?.rankStyles),
    appConfig,
  });
  if (!listing) return null;

  const rows = buildBusinessObjectRowsFromLibrary({
    listing,
    items: library?.items,
    newId: nanoid,
  });
  const count = await createBusinessObjectsFromPromptIaService({ rows });

  const { linkedCount } = await syncBusinessObjectsTagLinksService({
    businessObjectIds: rows.filter((row) => row.tagLinks).map((row) => row.id),
    annotationTemplates:
      annotationTemplates ?? (await getScopeAnnotationTemplates(scopeId)),
    hasHoursBudget: Boolean(
      getBusinessObjectType(typeKey)?.features?.hoursBudget
    ),
  });

  return { listing, count, linkedCount };
}
