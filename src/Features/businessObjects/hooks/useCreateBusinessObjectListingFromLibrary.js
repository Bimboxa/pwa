import { useDispatch } from "react-redux";

import { nanoid } from "nanoid";

import { triggerBusinessObjectsUpdate } from "../businessObjectsSlice";

import useCreateBusinessObjectListing from "./useCreateBusinessObjectListing";
import useScopeAnnotationTags from "./useScopeAnnotationTags";
import createBusinessObjectsFromPromptIaService from "../services/createBusinessObjectsFromPromptIaService";
import syncBusinessObjectsTagLinksService from "../services/syncBusinessObjectsTagLinksService";
import buildBusinessObjectRowsFromLibrary from "../utils/buildBusinessObjectRowsFromLibrary";
import { normalizeRankStyles } from "../utils/businessObjectRankStyles";
import {
  DEFAULT_BUSINESS_OBJECT_TYPE_KEY,
  getBusinessObjectType,
} from "../data/businessObjectTypesCatalog";

// Creates a business-object listing from a library — an org library
// (appConfig.businessObjectsLibraries) or a favorite
// (useFavoriteBusinessObjectListings), same shape: the listing (with the
// library's « Style par rang », rankStyles), its rows,
// then the tag links of the rows are applied once (same rule as « Mettre à
// jour les liens ») against the annotation templates of the selected scope,
// so the quantities are fed right away by the templates carrying the tags.
// Templates added to the Krto later are picked up by « Mettre à jour les
// liens ».
// create({library, name, canLocateBusinessObjects})
// => {listing, count, linkedCount} — rows created, template links added.
export default function useCreateBusinessObjectListingFromLibrary() {
  const dispatch = useDispatch();
  const createBusinessObjectListing = useCreateBusinessObjectListing();
  const { annotationTemplates } = useScopeAnnotationTags();

  const create = async ({ library, name, canLocateBusinessObjects }) => {
    const typeKey = library?.typeKey ?? DEFAULT_BUSINESS_OBJECT_TYPE_KEY;
    const listing = await createBusinessObjectListing({
      name: name || library?.name,
      typeKey,
      canLocateBusinessObjects,
      // « Style par rang » of the library, written with the listing
      rankStyles: normalizeRankStyles(library?.rankStyles),
    });
    if (!listing) return null;

    const rows = buildBusinessObjectRowsFromLibrary({
      listing,
      items: library?.items,
      newId: nanoid,
    });
    const count = await createBusinessObjectsFromPromptIaService({ rows });

    const { linkedCount } = await syncBusinessObjectsTagLinksService({
      businessObjectIds: rows
        .filter((row) => row.tagLinks)
        .map((row) => row.id),
      annotationTemplates,
      hasHoursBudget: Boolean(
        getBusinessObjectType(typeKey)?.features?.hoursBudget
      ),
    });

    dispatch(triggerBusinessObjectsUpdate());
    return { listing, count, linkedCount };
  };

  return create;
}
