import { createSelector } from "@reduxjs/toolkit";

import { selectPluginUrlsByKey } from "Features/scopeConfig/utils/scopeConfigSelectors";

import { getPluginKeyFromModuleKey } from "./pluginKeys";
import {
  PLUGIN_MANIFEST_PATH,
  getDefaultPluginManifestUrl,
  normalizePluginUrl,
} from "./pluginUrls";

export { PLUGIN_MANIFEST_PATH, normalizePluginUrl };

const EMPTY = [];

// Plugins declared by the org appConfig:
//
//   features:
//     plugins:
//       items:
//         - key: MY_PLUGIN
//           label: Mon plugin
//           iconKey: engineering          # viewers/data/moduleIconsMap.js
//           url: "https://.../index.html" # the plugin's entry page
//           manifestUrl: "https://.../bimboxa/bimboxa-plugin.json"   # optional
//           allowUrlOverride: true        # optional, see canOverridePluginUrl
//           grantedPermissions: [scope:read, annotations:read, storage]
//
// The declaration is the TRUST decision (which origin, which permissions):
// it ships with the PWA. Everything else (screens, business logic, the
// permissions the plugin actually asks for) is read at runtime from the
// plugin's own URL.
export function selectOrgPluginItems(s) {
  return s.appConfig.value?.features?.plugins?.items ?? EMPTY;
}

// Plugins installed on this device from a manifest file (Configuration >
// Plugins, pluginsSlice): same item shape, plus `isInstalled` and the
// `manifest` of the file. There the trust decision is the user's, taken
// when he reviews the address and the permissions at install time.
export function selectInstalledPluginItems(s) {
  return s.plugins?.installedItems ?? EMPTY;
}

// Every plugin the app knows. A plugin of the org keeps its key: an
// installed one with the same key is ignored.
export const selectDeclaredPluginItems = createSelector(
  [selectOrgPluginItems, selectInstalledPluginItems],
  (orgItems, installedItems) =>
    installedItems.length
      ? [
          ...orgItems,
          ...installedItems.filter(
            (item) => !orgItems.some((orgItem) => orgItem.key === item.key)
          ),
        ]
      : orgItems
);

// True when the PWA itself is served from a developer's machine (vite dev
// server, local preview) — never the case for a deployed PWA.
export function isLocalDevHost() {
  if (typeof window === "undefined") return false;
  const host = window.location?.hostname ?? "";
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host.endsWith(".localhost")
  );
}

// Can the opened scope set this plugin's address? Yes when the org marked
// the plugin `allowUrlOverride`: the scope then chooses the ORIGIN that
// receives the plugin's granted permissions, so the org must have accepted
// that. Always yes on a local dev host: a plugin author points a local PWA
// at the plugin under development without touching the org config.
export function canOverridePluginUrl(item) {
  return Boolean(item) && (Boolean(item.allowUrlOverride) || isLocalDevHost());
}

// The declared plugin, served from the address set for the opened scope
// (Configuration > module page), when the scope may set it.
export function applyPluginUrlOverride(item, rawUrl) {
  if (!canOverridePluginUrl(item)) return item;
  const url = normalizePluginUrl(rawUrl);
  if (!url || url === item.url) return item;
  return {
    ...item,
    url,
    manifestUrl: getDefaultPluginManifestUrl(url),
    declaredUrl: item.url,
  };
}

// The plugins as the opened scope sees them. Memoized: consumers rely on a
// stable reference (effects, memo dependencies).
export const selectPluginItems = createSelector(
  [selectDeclaredPluginItems, selectPluginUrlsByKey],
  (items, urlsByKey) =>
    items.some((item) => canOverridePluginUrl(item) && urlsByKey[item.key])
      ? items.map((item) => applyPluginUrlOverride(item, urlsByKey[item.key]))
      : items
);

export function selectSelectedPlugin(s) {
  const pluginKey = getPluginKeyFromModuleKey(s.viewers.selectedViewerKey);
  if (!pluginKey) return null;
  return selectPluginItems(s).find((p) => p.key === pluginKey) ?? null;
}

// Origin a plugin's messages must come from, or null when its url is
// unusable (relative, malformed, or not http/https).
export function getPluginOrigin(plugin) {
  try {
    const url = new URL(plugin?.url);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}
