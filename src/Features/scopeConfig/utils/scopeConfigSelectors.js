// Plain selectors over the dexie-synced scopeConfig slice.
//
// Default configuration of a scope (no db.scopeConfigs row yet, or field
// missing on an imported row): the org appConfig may list the modules
// enabled by default (features.scopeConfig.defaultEnabledModuleKeys — e.g.
// edx enables Photos, Carnet de plans, Viewer besides the core modules);
// without it only the core modules (Fonds de plan, Dessin) are enabled. The
// advanced tools below start disabled. The first toggle creates the row
// seeded from these defaults (useScopeConfigActions).
//
// Configurations (Data/<org>/configurations, yaml default) express modules
// in the ENABLED form; the persisted row keeps the DISABLED form
// (disabledModuleKeys). getDisabledModuleKeysFromEnabled is the single
// conversion point.

import { BUSINESS_OBJECTS_MODULE_KEYS } from "Features/businessObjects/utils/businessObjectModuleKeys";

// Modules of the left band that a scope may enable or disable: the
// useViewers.jsx catalog minus the locked modules (SCOPE, BASE_MAPS, MAP) and
// the hard-disabled entries. Keep in sync when a module is added; the
// business-objects modules (one per registered type) come from the registry.
export const CONFIGURABLE_MODULE_KEYS = [
  "PHOTOS",
  "POINT_OF_VIEW",
  "PORTFOLIO",
  "THREED",
  "MESHES",
  "ZONES",
  "COMMENTS",
  ...BUSINESS_OBJECTS_MODULE_KEYS,
];

// Core modules a scope may still disable (enabled by default): never part of
// CONFIGURABLE_MODULE_KEYS, so no default list, enabled-form conversion or
// knownModuleKeys stamp ever disables them — they are disabled only when a
// row's disabledModuleKeys lists them (configuration
// scopeConfig.disabledCoreModuleKeys, or the Configuration dialog toggle).
export const OPTIONAL_CORE_MODULE_KEYS = ["SCOPE"];

// Hardcoded default: only the core modules stay enabled.
export const DEFAULT_DISABLED_MODULE_KEYS = [...CONFIGURABLE_MODULE_KEYS];

// The persisted disabledModuleKeys is the DISABLED form, so a module added
// to the catalog after a row was written is absent from it — and would read
// as enabled. Rows therefore stamp the configurable keys they know
// (knownModuleKeys, rewritten on every write); a module the row does not
// know follows the org default like a scope without a row. Rows written
// before the stamp existed knew exactly this set.
export const LEGACY_KNOWN_MODULE_KEYS = [
  "PHOTOS",
  "POINT_OF_VIEW",
  "PORTFOLIO",
  "THREED",
  "MESHES",
  "ZONES",
  "BUSINESS_OBJECTS",
];

// Effective disabled list of a row: its disabled keys + the configurable
// keys it does not know that the org default disables. Pure, shared with the
// row writers (they materialize this list before re-stamping
// knownModuleKeys).
export function getEffectiveDisabledModuleKeys(row, defaultDisabledModuleKeys) {
  if (!row?.disabledModuleKeys) return defaultDisabledModuleKeys;
  const known = new Set(row.knownModuleKeys ?? LEGACY_KNOWN_MODULE_KEYS);
  const unknownDisabled = CONFIGURABLE_MODULE_KEYS.filter(
    (k) => !known.has(k) && defaultDisabledModuleKeys.includes(k)
  );
  if (unknownDisabled.length === 0) return row.disabledModuleKeys;
  return [
    ...row.disabledModuleKeys,
    ...unknownDisabled.filter((k) => !row.disabledModuleKeys.includes(k)),
  ];
}

// Enabled form -> persisted disabled form. Unknown or core keys in the
// enabled list are ignored (core modules can never be disabled anyway).
export function getDisabledModuleKeysFromEnabled(enabledModuleKeys) {
  const enabled = new Set(enabledModuleKeys ?? []);
  return CONFIGURABLE_MODULE_KEYS.filter((k) => !enabled.has(k));
}

export const DEFAULT_DISABLED_TOOL_KEYS = [
  "ANNOTATIONS_AUTO",
  "CHAT",
  "ELEVATION",
  "IMPORT_ANNOTATIONS",
  "PROMPT_IA_SCOPE",
  "RESOURCES",
];

// Opt-in tools: off unless the scope explicitly enables them. The persisted
// disabledToolKeys is the DISABLED form, so a row (or a Krto configuration)
// written before such a tool existed does not list it — and would read as
// enabled. A row therefore stamps the opt-in keys it knows (knownToolKeys,
// written by the root tool toggle); an opt-in tool the row does not know
// stays disabled. Same idea as knownModuleKeys for the modules.
export const OPT_IN_TOOL_KEYS = ["PROMPT_IA_SCOPE"];

// Effective root-disabled list of a row: its disabled keys + the opt-in
// tools it does not know. Pure, shared with the row writers.
export function getEffectiveDisabledToolKeys(row) {
  if (!row?.disabledToolKeys) return DEFAULT_DISABLED_TOOL_KEYS;
  const known = row.knownToolKeys ?? [];
  const unknownOptIn = OPT_IN_TOOL_KEYS.filter(
    (k) => !known.includes(k) && !row.disabledToolKeys.includes(k)
  );
  if (unknownOptIn.length === 0) return row.disabledToolKeys;
  return [...row.disabledToolKeys, ...unknownOptIn];
}

const EMPTY_OBJ = {};

export function selectSelectedScopeConfig(s) {
  const scopeId = s.scopes.selectedScopeId;
  return scopeId ? (s.scopeConfig.itemsByScopeId[scopeId] ?? null) : null;
}

// Org-level default (appConfig, enabled form) > hardcoded default. Returns
// the DISABLED form consumed by the row writers. Pure accessor shared with
// the non-hook code paths (createScopeConfig callers).
export function getDefaultDisabledModuleKeys(appConfig) {
  const enabled = appConfig?.features?.scopeConfig?.defaultEnabledModuleKeys;
  return enabled
    ? getDisabledModuleKeysFromEnabled(enabled)
    : DEFAULT_DISABLED_MODULE_KEYS;
}

// Memoized on the appConfig reference: `getDefaultDisabledModuleKeys`
// rebuilds an array on every call, and a selector returning a fresh
// reference re-renders every `useSelector` consumer (useViewers → the whole
// left band) on every store update.
let _defaultDisabledMemo = { appConfig: undefined, value: null };

export function selectDefaultDisabledModuleKeys(s) {
  const appConfig = s.appConfig.value;
  if (
    _defaultDisabledMemo.appConfig !== appConfig ||
    !_defaultDisabledMemo.value
  ) {
    _defaultDisabledMemo = {
      appConfig,
      value: getDefaultDisabledModuleKeys(appConfig),
    };
  }
  return _defaultDisabledMemo.value;
}

// Memoized on the (row, default) pair: the effective list may be a fresh
// array, and a selector returning a fresh reference re-renders every
// consumer (useViewers → the whole left band) on every store update.
let _disabledModuleKeysMemo = { row: undefined, def: undefined, value: null };

export function selectDisabledModuleKeys(s) {
  const row = selectSelectedScopeConfig(s);
  const def = selectDefaultDisabledModuleKeys(s);
  if (
    _disabledModuleKeysMemo.row !== row ||
    _disabledModuleKeysMemo.def !== def ||
    !_disabledModuleKeysMemo.value
  ) {
    _disabledModuleKeysMemo = {
      row,
      def,
      value: getEffectiveDisabledModuleKeys(row, def),
    };
  }
  return _disabledModuleKeysMemo.value;
}

// Memoized on the row: the effective list may be a fresh array (see
// selectDisabledModuleKeys).
let _disabledToolKeysMemo = { row: undefined, value: null };

export function selectDisabledToolKeys(s) {
  const row = selectSelectedScopeConfig(s);
  if (_disabledToolKeysMemo.row !== row || !_disabledToolKeysMemo.value) {
    _disabledToolKeysMemo = { row, value: getEffectiveDisabledToolKeys(row) };
  }
  return _disabledToolKeysMemo.value;
}

// Plugin modules (Features/plugins) enabled for the scope, ENABLED form:
// a plugin is opt-in, so a scope without the field shows none. Scope row >
// Krto configuration the scope was created from (scopeConfig
// .enabledPluginModuleKeys) > none. Every branch returns a stored array, so
// the reference stays stable.
const EMPTY_ARR = [];

export function selectEnabledPluginModuleKeys(s) {
  const fromRow = selectSelectedScopeConfig(s)?.enabledPluginModuleKeys;
  if (Array.isArray(fromRow)) return fromRow;
  const fromPreset = selectPresetScopeConfig(s)?.enabledPluginModuleKeys;
  return Array.isArray(fromPreset) ? fromPreset : EMPTY_ARR;
}

// Per-scope address of a plugin's page ({pluginKey: url}), set from the
// module page of the Configuration dialog. Honored only for the plugins the
// org appConfig marks `allowUrlOverride` (Features/plugins selectPluginItems).
export function selectPluginUrlsByKey(s) {
  return selectSelectedScopeConfig(s)?.pluginUrlsByKey ?? EMPTY_OBJ;
}

export function selectDisabledToolKeysByModule(s) {
  return selectSelectedScopeConfig(s)?.disabledToolKeysByModule ?? EMPTY_OBJ;
}

// Creation-preset defaults also apply to older scopes that did not persist
// module presentation settings. Explicit scope overrides still take precedence.
// Krto configuration the selected scope was created from
// (appConfig.features.krtoConfigurations.items), or null. Matched on
// scope.configurationKey, falling back to the legacy scope.presetScopeKey.
export function selectSelectedScopeConfiguration(s) {
  const scope = s.scopes.scopesById?.[s.scopes.selectedScopeId];
  const key = scope?.configurationKey ?? scope?.presetScopeKey;
  if (!key) return null;
  return (
    s.appConfig.value?.features?.krtoConfigurations?.items?.find(
      (configuration) => configuration.key === key
    ) ?? null
  );
}

export function selectPresetScopeConfig(s) {
  return selectSelectedScopeConfiguration(s)?.scopeConfig ?? EMPTY_OBJ;
}

// Tutorial of the selected scope's configuration ({ markdown, basePath },
// resolved by resolveAppConfig from configurations/tutorials/<key>.md), or
// null — the right-band TUTORIAL tool is hidden then.
export function selectSelectedScopeTutorial(s) {
  return selectSelectedScopeConfiguration(s)?.tutorial ?? null;
}

// Per-scope module label overrides ({moduleKey: label}). Empty by default —
// the module catalog falls back to its appConfig / hardcoded labels.
export function selectModuleLabelsByKey(s) {
  return selectSelectedScopeConfig(s)?.moduleLabelsByKey ?? EMPTY_OBJ;
}

// Per-scope module icon overrides ({moduleKey: iconKey of
// viewers/data/moduleIconsMap.js}). Empty by default — the module catalog
// falls back to the type's default icon.
export function selectModuleIconKeysByKey(s) {
  return selectSelectedScopeConfig(s)?.moduleIconKeysByKey ?? EMPTY_OBJ;
}

// Per-scope order of the left-band modules (full list of module keys, locked
// and disabled ones included). null => catalog order. Applied by useViewers
// through sortModulesByOrder; the row's own array keeps the reference stable.
export function selectModuleOrder(s) {
  return (
    selectSelectedScopeConfig(s)?.moduleOrder ??
    selectPresetScopeConfig(s)?.moduleOrder ??
    null
  );
}

// Per-scope order of the right-band tools (full list of tool keys, locked
// ones included). null => catalog order. Applied by useRightPanelTools
// through sortToolsByOrder; the row's own array keeps the reference stable.
export function selectToolOrder(s) {
  return selectSelectedScopeConfig(s)?.toolOrder ?? null;
}

// Layers mode of the scope: "BASE_MAP" (db.layers, one list per base map —
// the historical mechanism, default) or "GLOBAL" (db.globalLayers, one list
// shared by every base map of the scope; the tasks of the PLANNING module
// point at global layers). Same UI either way (Features/layers).
export const LAYERS_MODES = ["BASE_MAP", "GLOBAL"];
export const DEFAULT_LAYERS_MODE = "BASE_MAP";

export function selectLayersMode(s) {
  const mode = selectSelectedScopeConfig(s)?.layersMode;
  return LAYERS_MODES.includes(mode) ? mode : DEFAULT_LAYERS_MODE;
}

// Loupe of the 2D drawing helper (CardLoupe). Off by default: the card is
// hidden, the image detection keeps running in a hidden container.
export const DEFAULT_LOUPE_ENABLED = false;

export function selectIsLoupeEnabled(s) {
  return selectSelectedScopeConfig(s)?.loupeEnabled ?? DEFAULT_LOUPE_ENABLED;
}

// Suffixes offered in the meshes export table of the Maillage module (one
// row per mesh and per active suffix: M-1-P, M-1-S, ...). Scope row > org
// default (appConfig) > none. Every branch returns a stored array, so the
// reference stays stable.
export const DEFAULT_MESH_EXPORT_SUFFIXES = [];

export function selectMeshExportSuffixes(s) {
  const fromRow = selectSelectedScopeConfig(s)?.meshExportSuffixes;
  if (Array.isArray(fromRow)) return fromRow;
  const fromAppConfig =
    s.appConfig.value?.features?.scopeConfig?.defaultMeshExportSuffixes;
  return Array.isArray(fromAppConfig)
    ? fromAppConfig
    : DEFAULT_MESH_EXPORT_SUFFIXES;
}
