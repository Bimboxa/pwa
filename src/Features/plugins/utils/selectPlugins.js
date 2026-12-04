import { getPluginKeyFromModuleKey } from "./pluginKeys";

const EMPTY = [];

// Plugins declared by the org appConfig:
//
//   features:
//     plugins:
//       items:
//         - key: NOTE_CALCUL
//           label: Notes de calcul
//           iconKey: engineering          # viewers/data/moduleIconsMap.js
//           url: "https://.../index.html" # the plugin's entry page
//           grantedPermissions: [scope:read, annotations:read, storage]
//
// The declaration is the TRUST decision (which origin, which permissions):
// it ships with the PWA. Everything else (screens, business logic, the
// permissions the plugin actually asks for) is read at runtime from the
// plugin's own URL.
export function selectPluginItems(s) {
  return s.appConfig.value?.features?.plugins?.items ?? EMPTY;
}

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
