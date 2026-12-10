import { useMemo } from "react";
import { useSelector } from "react-redux";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useListings from "Features/listings/hooks/useListings";
import useAppConfig from "Features/appConfig/hooks/useAppConfig";

import getTemplateTagKeys from "../utils/getTemplateTagKeys";

// Tags of the selected scope: the mapping categories carried by the
// annotation templates of the scope's annotation listings.
// => {
//   annotationTemplates: templates of the scope,
//   tags: [{tagKey, label, nomenclatureLabel, categoryLabel, templatesCount}],
//   tagByKey,
//   mappingCategories: appConfig.mappingCategories restricted to the scope's
//     tags (same shape, for DialogAddMappingCategories),
//   getTagLabel(tagKey): "Nomenclature > Catégorie" (also for a tag no
//     template of the scope carries anymore),
// }
// options.annotationTemplates: the project's templates when the caller
// already holds them (no second query).
export default function useScopeAnnotationTags(options) {
  // data

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const providedTemplates = options?.annotationTemplates;
  const queriedTemplates = useAnnotationTemplates({
    skip: providedTemplates !== undefined,
  });
  const allTemplates = providedTemplates ?? queriedTemplates;
  const { value: listings } = useListings({
    filterByScopeId: selectedScopeId,
    filterByEntityModelType: "LOCATED_ENTITY",
  });
  const appConfig = useAppConfig();
  const allMappingCategories = appConfig?.mappingCategories;

  // helpers

  return useMemo(() => {
    const listingIds = new Set((listings ?? []).map((l) => l.id));
    const annotationTemplates = (allTemplates ?? []).filter((t) =>
      listingIds.has(t.listingId)
    );

    const countByKey = new Map();
    annotationTemplates.forEach((template) => {
      getTemplateTagKeys(template).forEach((key) =>
        countByKey.set(key, (countByKey.get(key) ?? 0) + 1)
      );
    });

    function resolve(tagKey) {
      const [nomenclatureKey, categoryKey] = tagKey.split(":");
      const nomenclature = (allMappingCategories ?? []).find(
        (n) => n.nomenclature.key === nomenclatureKey
      );
      const category = nomenclature?.categories.find(
        (c) => c.key === categoryKey
      );
      const nomenclatureLabel =
        nomenclature?.nomenclature.label ?? nomenclatureKey;
      const categoryLabel = category?.label ?? categoryKey;
      return {
        nomenclatureLabel,
        categoryLabel,
        label: `${nomenclatureLabel} > ${categoryLabel}`,
      };
    }

    // registry order first, then the tags unknown to the registry
    const tags = [];
    const tagByKey = {};
    const mappingCategories = [];
    const push = (tagKey) => {
      const tag = {
        tagKey,
        ...resolve(tagKey),
        templatesCount: countByKey.get(tagKey) ?? 0,
      };
      tags.push(tag);
      tagByKey[tagKey] = tag;
    };
    (allMappingCategories ?? []).forEach((n) => {
      const categories = n.categories.filter((c) =>
        countByKey.has(`${n.nomenclature.key}:${c.key}`)
      );
      if (categories.length === 0) return;
      mappingCategories.push({ nomenclature: n.nomenclature, categories });
      categories.forEach((c) => push(`${n.nomenclature.key}:${c.key}`));
    });
    const unknownByNomenclature = new Map();
    [...countByKey.keys()].forEach((tagKey) => {
      if (tagByKey[tagKey]) return;
      push(tagKey);
      const [nomenclatureKey, categoryKey] = tagKey.split(":");
      if (!unknownByNomenclature.has(nomenclatureKey))
        unknownByNomenclature.set(nomenclatureKey, []);
      unknownByNomenclature
        .get(nomenclatureKey)
        .push({ key: categoryKey, label: categoryKey });
    });
    unknownByNomenclature.forEach((categories, key) => {
      const existing = mappingCategories.find(
        (n) => n.nomenclature.key === key
      );
      if (existing)
        mappingCategories[mappingCategories.indexOf(existing)] = {
          ...existing,
          categories: [...existing.categories, ...categories],
        };
      else
        mappingCategories.push({
          nomenclature: {
            key,
            label: tagByKey[`${key}:${categories[0].key}`].nomenclatureLabel,
          },
          categories,
        });
    });

    return {
      annotationTemplates,
      tags,
      tagByKey,
      mappingCategories,
      getTagLabel: (tagKey) => tagByKey[tagKey]?.label ?? resolve(tagKey).label,
    };
  }, [allTemplates, listings, allMappingCategories]);
}
