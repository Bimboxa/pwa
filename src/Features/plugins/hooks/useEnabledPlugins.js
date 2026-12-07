import { useMemo } from "react";

import { useSelector } from "react-redux";

import { selectEnabledPluginModuleKeys } from "Features/scopeConfig/utils/scopeConfigSelectors";

import usePluginManifests from "./usePluginManifests";

import { getPluginModuleKey } from "../utils/pluginKeys";
import { getPluginOrigin, selectPluginItems } from "../utils/selectPlugins";

// Plugins enabled for the opened scope (scope configuration, opt-in), each
// with its manifest when one could be read: [{ plugin, manifest | null }].
export default function useEnabledPlugins() {
  // data

  const items = useSelector(selectPluginItems);
  const enabledModuleKeys = useSelector(selectEnabledPluginModuleKeys);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const manifests = usePluginManifests();

  // main

  return useMemo(() => {
    if (!scopeId) return [];
    return items
      .filter((item) => item?.key && getPluginOrigin(item))
      .filter((item) => enabledModuleKeys.includes(getPluginModuleKey(item.key)))
      .map((plugin) => ({ plugin, manifest: manifests[plugin.key] ?? null }));
  }, [items, enabledModuleKeys, scopeId, manifests]);
}
