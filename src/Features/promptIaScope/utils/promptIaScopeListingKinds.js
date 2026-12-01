// Kinds of listings the « Prompt IA » tool of the SCOPE module may ask the AI
// to create. Each kind belongs to a module of the left band: a kind whose
// module is not active in the scope is never offered (no « Points » module →
// no issue asked).
//
// Pure: no import, so it runs under `node --test`.

export const ANNOTATIONS_KIND = "ANNOTATIONS";
export const ISSUE_KIND = "ISSUE";

export const PROMPT_IA_SCOPE_KINDS = [
  {
    key: ANNOTATIONS_KIND,
    moduleKey: "MAP",
    label: "Annotations",
    description: "Listes, modèles et annotations sur les fonds de plan",
  },
  {
    key: "QUANTITY",
    moduleKey: "BUSINESS_OBJECTS_QUANTITY",
    businessObjectType: "QUANTITY",
    description: "Articles de la DPGF, reliés aux modèles d'annotations",
  },
  {
    key: "STANDARD",
    moduleKey: "BUSINESS_OBJECTS",
    businessObjectType: "STANDARD",
    description: "Liste d'ouvrages, reliés aux annotations",
  },
  {
    key: "NOMENCLATURE",
    moduleKey: "BUSINESS_OBJECTS_NOMENCLATURE",
    businessObjectType: "NOMENCLATURE",
    description: "Nomenclature tirée des documents",
  },
  {
    key: ISSUE_KIND,
    moduleKey: "BUSINESS_OBJECTS_ISSUE",
    description: "Doutes et incohérences à vérifier",
  },
];

/**
 * Kinds offered in a scope, in catalog order.
 *
 * @param {Array<{key: string, label?: string}>} modules - active modules of
 *   the scope (useViewers)
 * @returns {Array<{key, moduleKey, label, description, businessObjectType?}>}
 */
export function getAvailablePromptIaScopeKinds(modules) {
  const moduleByKey = new Map((modules ?? []).map((m) => [m.key, m]));
  return PROMPT_IA_SCOPE_KINDS.filter((kind) =>
    moduleByKey.has(kind.moduleKey)
  ).map((kind) => ({
    ...kind,
    // business-object kinds are named like their module (label overrides of
    // the scope included)
    label: kind.label ?? moduleByKey.get(kind.moduleKey).label ?? kind.key,
  }));
}

/**
 * What the selected kinds ask for (`requested` of contexte.json).
 *
 * @param {Array<Object>} kinds - available kinds
 * @param {Iterable<string>} selectedKeys
 * @returns {{annotations: boolean, businessObjectListingTypes: string[], issues: boolean}}
 */
export function getPromptIaScopeRequest(kinds, selectedKeys) {
  const selected = new Set(selectedKeys ?? []);
  const picked = (kinds ?? []).filter((kind) => selected.has(kind.key));
  return {
    annotations: picked.some((kind) => kind.key === ANNOTATIONS_KIND),
    businessObjectListingTypes: picked
      .map((kind) => kind.businessObjectType)
      .filter(Boolean),
    issues: picked.some((kind) => kind.key === ISSUE_KIND),
  };
}
