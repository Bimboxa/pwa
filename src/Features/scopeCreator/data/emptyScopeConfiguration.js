import { DEFAULT_DISABLED_TOOL_KEYS } from "Features/scopeConfig/utils/scopeConfigSelectors";

/*
 * Built-in configuration of the "vide" scope (dashboard "Krto vide" button,
 * compact dialog default entry). Same shape as a Data/<org>/configurations
 * item, minus key / card fields — it never shows in the card selector.
 *
 * - no annotation listing at all (no library);
 * - void configuration (`isVoid`, see utils/isVoidKrtoConfiguration): the
 *   project's existing baseMap listings are all hidden for the scope, which
 *   gets its own "Fonds de plan" listing;
 * - only the two core modules (Fonds de plan, Dessin) enabled, app default
 *   tools.
 */
// « Usage » keyword (keywords.type) the built-in "vide" card is listed under
// in the selector: shown and counted with the configurations tagged with it.
export const EMPTY_SCOPE_USAGE_KEYWORD = "Générique";

const EMPTY_SCOPE_CONFIGURATION = {
  isVoid: true,
  baseMaps: {
    disableExistingListings: true,
    listings: [{ name: "Fonds de plan", items: [] }],
  },
  annotations: { libraryKeys: [] },
  scopeConfig: {
    enabledModuleKeys: [],
    disabledToolKeys: [...DEFAULT_DISABLED_TOOL_KEYS],
    disabledToolKeysByModule: {},
  },
};

export default EMPTY_SCOPE_CONFIGURATION;
