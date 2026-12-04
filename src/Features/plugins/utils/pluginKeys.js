// A plugin declared in the org appConfig (features.plugins.items) shows up
// as ONE module of the left band, keyed "PLUGIN:<pluginKey>".

export const PLUGIN_MODULE_PREFIX = "PLUGIN:";

export const getPluginModuleKey = (pluginKey) =>
  `${PLUGIN_MODULE_PREFIX}${pluginKey}`;

export const isPluginModuleKey = (moduleKey) =>
  typeof moduleKey === "string" && moduleKey.startsWith(PLUGIN_MODULE_PREFIX);

export const getPluginKeyFromModuleKey = (moduleKey) =>
  isPluginModuleKey(moduleKey)
    ? moduleKey.slice(PLUGIN_MODULE_PREFIX.length)
    : null;
