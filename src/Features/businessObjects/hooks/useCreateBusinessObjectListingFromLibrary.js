import { useDispatch, useSelector } from "react-redux";

import { triggerBusinessObjectsUpdate } from "../businessObjectsSlice";
import { triggerAnnotationTemplatesUpdate } from "Features/annotations/annotationsSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";

import useScopeAnnotationTags from "./useScopeAnnotationTags";
import createBusinessObjectListingFromLibraryService from "../services/createBusinessObjectListingFromLibraryService";

// Creates a business-object listing from a library — an org library
// (appConfig.businessObjectsLibraries) or a favorite
// (useFavoriteBusinessObjectListings), same shape: the listing (with the
// library's « Style par rang », rankStyles), its rows,
// then the tag links of the rows are applied once (same rule as « Mettre à
// jour les liens ») against the annotation templates of the selected scope,
// so the quantities are fed right away by the templates carrying the tags.
// Templates added to the Krto later are picked up by « Mettre à jour les
// liens ». The work is done by createBusinessObjectListingFromLibraryService
// (shared with the Krto creation flow).
// create({library, name, canLocateBusinessObjects})
// => {listing, count, linkedCount} — rows created, template links added.
export default function useCreateBusinessObjectListingFromLibrary() {
  const dispatch = useDispatch();
  const appConfig = useAppConfig();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const { annotationTemplates } = useScopeAnnotationTags();

  const create = async ({ library, name, canLocateBusinessObjects }) => {
    const result = await createBusinessObjectListingFromLibraryService({
      projectId,
      scopeId,
      library,
      name,
      canLocateBusinessObjects,
      annotationTemplates,
      appConfig,
    });
    if (!result) return null;

    // the listing service may seed a default location template
    dispatch(triggerAnnotationTemplatesUpdate());
    dispatch(triggerBusinessObjectsUpdate());
    return result;
  };

  return create;
}
