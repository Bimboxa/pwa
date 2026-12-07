// A plugin declared in the org appConfig (features.plugins.items) shows up
// as ONE module of the left band, keyed "PLUGIN:<pluginKey>", and as one
// right-panel tool per tool surface of its manifest, keyed
// "PLUGIN_TOOL:<pluginKey>:<toolKey>".

export const PLUGIN_MODULE_PREFIX = "PLUGIN:";
export const PLUGIN_TOOL_PREFIX = "PLUGIN_TOOL:";

// Value of viewers.editorKeyByModule for a plugin module displayed full
// screen (its "main" surface). "MAP" / "THREED" mean: the plan, with the
// plugin docked beside it (its "panel" surface).
export const PLUGIN_MAIN_EDITOR_KEY = "PLUGIN_MAIN";

export const getPluginModuleKey = (pluginKey) =>
  `${PLUGIN_MODULE_PREFIX}${pluginKey}`;

export const isPluginModuleKey = (moduleKey) =>
  typeof moduleKey === "string" && moduleKey.startsWith(PLUGIN_MODULE_PREFIX);

export const getPluginKeyFromModuleKey = (moduleKey) =>
  isPluginModuleKey(moduleKey)
    ? moduleKey.slice(PLUGIN_MODULE_PREFIX.length)
    : null;

export const getPluginToolKey = (pluginKey, toolKey) =>
  `${PLUGIN_TOOL_PREFIX}${pluginKey}:${toolKey}`;

export const isPluginToolKey = (key) =>
  typeof key === "string" && key.startsWith(PLUGIN_TOOL_PREFIX);

// "PLUGIN_TOOL:NOTE_CALCUL:verifications" -> { pluginKey, toolKey }
export function parsePluginToolKey(key) {
  if (!isPluginToolKey(key)) return null;
  const rest = key.slice(PLUGIN_TOOL_PREFIX.length);
  const index = rest.indexOf(":");
  if (index <= 0) return null;
  return { pluginKey: rest.slice(0, index), toolKey: rest.slice(index + 1) };
}
