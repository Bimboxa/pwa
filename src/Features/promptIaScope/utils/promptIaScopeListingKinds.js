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
 * @param {Array<{key: string, label?: string}>} modules - modules the kinds
 *   are offered for (useViewers): the active ones, or every module of the app
 *   when `activeModuleKeys` tells which are active in the scope
 * @param {Object} [options]
 * @param {Iterable<string>} [options.activeModuleKeys] - omitted: every
 *   module given is active
 * @returns {Array<{key, moduleKey, label, description, active,
 *   businessObjectType?}>} `active` false = the module is not shown in the
 *   scope yet (importing a listing of that kind enables it)
 */
export function getAvailablePromptIaScopeKinds(
  modules,
  { activeModuleKeys } = {}
) {
  const activeKeys = activeModuleKeys ? new Set(activeModuleKeys) : null;
  const moduleByKey = new Map((modules ?? []).map((m) => [m.key, m]));
  return PROMPT_IA_SCOPE_KINDS.filter((kind) =>
    moduleByKey.has(kind.moduleKey)
  ).map((kind) => ({
    ...kind,
    // business-object kinds are named like their module (label overrides of
    // the scope included)
    label: kind.label ?? moduleByKey.get(kind.moduleKey).label ?? kind.key,
    active: activeKeys ? activeKeys.has(kind.moduleKey) : true,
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
