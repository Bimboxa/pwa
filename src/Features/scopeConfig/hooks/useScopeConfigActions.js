import { useCallback } from "react";

import { useSelector } from "react-redux";

import { isPluginModuleKey } from "Features/plugins/utils/pluginKeys";

import {
  selectDefaultDisabledModuleKeys,
  selectEnabledPluginModuleKeys,
  getEffectiveDisabledModuleKeys,
  getEffectiveDisabledToolKeys,
  OPT_IN_TOOL_KEYS,
} from "../utils/scopeConfigSelectors";

import upsertScopeConfigService from "../services/upsertScopeConfigService";

function toggleKey(list, key) {
  const current = list ?? [];
  return current.includes(key)
    ? current.filter((k) => k !== key)
    : [...current, key];
}

// Write side of the per-scope module/tool activation (db.scopeConfigs).
export default function useScopeConfigActions() {
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const defaultDisabledModuleKeys = useSelector(
    selectDefaultDisabledModuleKeys
  );

  // Bound to the selected scope; the write itself (system write, row
  // seeding, knownModuleKeys stamp, local-change notification) lives in
  // upsertScopeConfigService, shared with the non-hook callers.
  const enabledPluginModuleKeys = useSelector(selectEnabledPluginModuleKeys);

  const upsert = useCallback(
    (computePatch) =>
      upsertScopeConfigService({
        scopeId,
        projectId,
        defaultDisabledModuleKeys,
        computePatch,
      }),
    [scopeId, projectId, defaultDisabledModuleKeys]
  );

  const toggleModule = useCallback(
    (moduleKey) =>
      upsert((row) =>
        isPluginModuleKey(moduleKey)
          ? {
              // Opt-in list (enabled form): seeded from what the scope was
              // showing (its row, else its Krto configuration).
              enabledPluginModuleKeys: toggleKey(
                row?.enabledPluginModuleKeys ?? enabledPluginModuleKeys,
                moduleKey
              ),
            }
          : {
              disabledModuleKeys: toggleKey(
                getEffectiveDisabledModuleKeys(row, defaultDisabledModuleKeys),
                moduleKey
              ),
            }
      ),
    [upsert, defaultDisabledModuleKeys, enabledPluginModuleKeys]
  );

  const toggleToolRoot = useCallback(
    (toolKey) =>
      upsert((row) => ({
        // Materialize the effective list, then stamp the opt-in tools the
        // row now knows (see getEffectiveDisabledToolKeys).
        disabledToolKeys: toggleKey(getEffectiveDisabledToolKeys(row), toolKey),
        knownToolKeys: [...OPT_IN_TOOL_KEYS],
      })),
    [upsert]
  );

  const toggleToolInModule = useCallback(
    (moduleKey, toolKey) =>
      upsert((row) => ({
        disabledToolKeysByModule: {
          ...(row?.disabledToolKeysByModule ?? {}),
          [moduleKey]: toggleKey(
            row?.disabledToolKeysByModule?.[moduleKey],
            toolKey
          ),
        },
      })),
    [upsert]
  );

  // "BASE_MAP" | "GLOBAL" (scopeConfigSelectors.selectLayersMode)
  const setLayersMode = useCallback(
    (layersMode) => upsert(() => ({ layersMode })),
    [upsert]
  );

  // Loupe of the 2D drawing helper (scopeConfigSelectors.selectIsLoupeEnabled)
  const setLoupeEnabled = useCallback(
    (loupeEnabled) => upsert(() => ({ loupeEnabled: Boolean(loupeEnabled) })),
    [upsert]
  );

  // Suffixes of the meshes export table (Maillage module,
  // scopeConfigSelectors.selectMeshExportSuffixes): trimmed, no blanks, no
  // duplicates. An empty list is stored as such (it hides the toggle).
  const setMeshExportSuffixes = useCallback(
    (suffixes) =>
      upsert(() => ({
        meshExportSuffixes: [
          ...new Set(
            (suffixes ?? []).map((s) => String(s).trim()).filter(Boolean)
          ),
        ],
      })),
    [upsert]
  );

  // Per-scope module label override (left band + panel headers). An empty /
  // whitespace label removes the override — the appConfig / hardcoded default
  // applies again.
  const setModuleLabel = useCallback(
    (moduleKey, label) =>
      upsert((row) => {
        const next = { ...(row?.moduleLabelsByKey ?? {}) };
        const trimmed = (label ?? "").trim();
        if (trimmed) next[moduleKey] = trimmed;
        else delete next[moduleKey];
        return { moduleLabelsByKey: next };
      }),
    [upsert]
  );

  // Per-scope address of a plugin's page (scopeConfigSelectors
  // .selectPluginUrlsByKey). Empty removes it: the org's address applies.
  const setPluginUrl = useCallback(
    (pluginKey, url) =>
      upsert((row) => {
        const next = { ...(row?.pluginUrlsByKey ?? {}) };
        const trimmed = (url ?? "").trim();
        if (trimmed) next[pluginKey] = trimmed;
        else delete next[pluginKey];
        return { pluginUrlsByKey: next };
      }),
    [upsert]
  );

  // Per-scope module icon override (left band, Configuration nav / mockup).
  // A null / empty key removes the override — the type's default icon
  // applies again.
  const setModuleIconKey = useCallback(
    (moduleKey, iconKey) =>
      upsert((row) => {
        const next = { ...(row?.moduleIconKeysByKey ?? {}) };
        if (iconKey) next[moduleKey] = iconKey;
        else delete next[moduleKey];
        return { moduleIconKeysByKey: next };
      }),
    [upsert]
  );

  // Per-scope order of the left-band modules: the full ordered list of
  // module keys (SectionModulesConfig rewrites it from the live catalog on
  // every drag, which also purges stale keys).
  const setModuleOrder = useCallback(
    (moduleKeys) => upsert(() => ({ moduleOrder: [...moduleKeys] })),
    [upsert]
  );

  // Per-scope order of the right-band tools, same contract as
  // setModuleOrder (SectionToolsConfig rewrites the full list on a drag).
  const setToolOrder = useCallback(
    (toolKeys) => upsert(() => ({ toolOrder: [...toolKeys] })),
    [upsert]
  );

  return {
    scopeId,
    toggleModule,
    toggleToolRoot,
    toggleToolInModule,
    setLayersMode,
    setLoupeEnabled,
    setMeshExportSuffixes,
    setModuleLabel,
    setPluginUrl,
    setModuleIconKey,
    setModuleOrder,
    setToolOrder,
  };
}
