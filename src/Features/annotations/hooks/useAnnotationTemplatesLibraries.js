import { useEffect, useMemo, useState } from "react";

import useFavoriteListings from "Features/listings/hooks/useFavoriteListings";

import sortAnnotationTemplatesByOrder from "../utils/sortAnnotationTemplatesByOrder";

// Dynamic loader for all annotationTemplatesLibraries files under Data/*/
const LIBRARY_LOADERS = import.meta.glob(
  "../../../Data/*/annotationTemplatesLibraries.js",
  { eager: false }
);

// Templates of a library as shown / created: sorted by order index with the
// members of a group brought together (sortAnnotationTemplatesByOrder — the
// array order is kept for templates without order index), each with an `id`
// that is only a selection key (`<libraryKey>::<index in the library>`).
function getLibraryTemplates(libraryKey, templates) {
  return sortAnnotationTemplatesByOrder(
    (templates ?? []).map((template, index) => ({
      ...template,
      id: `${libraryKey}::${index}`,
    }))
  );
}

// Libraries a template can be picked from (« Bibliothèque » tab of the
// « Nouveau gabarit » dialog): the org's libraries
// (Data/<org>/annotationTemplatesLibraries.js) and the favorite listings
// (useFavoriteListings, `isFavorite`), sorted by name.
// Returns [{ key, name, keywords, isFavorite, templates }].
export default function useAnnotationTemplatesLibraries() {
  const configCode = import.meta.env.VITE_CONFIG_CODE;

  // data

  const { favoriteListings } = useFavoriteListings();

  // state

  const [orgLibraries, setOrgLibraries] = useState([]);

  useEffect(() => {
    let cancelled = false;
    async function loadLibraries() {
      try {
        const loader =
          LIBRARY_LOADERS[
            `../../../Data/${configCode}/annotationTemplatesLibraries.js`
          ];
        const module = loader ? await loader() : null;
        if (!cancelled) setOrgLibraries(module?.default ?? []);
      } catch (error) {
        console.error("[useAnnotationTemplatesLibraries] load failed", error);
        if (!cancelled) setOrgLibraries([]);
      }
    }
    loadLibraries();
    return () => {
      cancelled = true;
    };
  }, [configCode]);

  return useMemo(() => {
    const libraries = [
      ...orgLibraries.map((library) => ({
        key: `lib_${library.key ?? library.name}`,
        name: library.name ?? library.key ?? "",
        keywords: library.keywords ?? [],
        isFavorite: false,
        templates: library.templates,
      })),
      ...favoriteListings.map((favorite) => ({
        key: `fav_${favorite.sourceListingId}`,
        name: favorite.name ?? "",
        keywords: [],
        isFavorite: true,
        templates: favorite.annotationTemplates,
      })),
    ];
    return libraries
      .filter((library) => library.templates?.length > 0)
      .map((library) => ({
        ...library,
        templates: getLibraryTemplates(library.key, library.templates),
      }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, "fr", { sensitivity: "base" })
      );
  }, [orgLibraries, favoriteListings]);
}
