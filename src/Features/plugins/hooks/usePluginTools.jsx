import { useMemo } from "react";

import { getModuleIconComponent } from "Features/viewers/data/moduleIconsMap";

import useEnabledPlugins from "./useEnabledPlugins";

import { getPluginModuleKey, getPluginToolKey } from "../utils/pluginKeys";

// Without `viewers` in the manifest a tool follows the plan: the drawing
// modules and the plugin's own module.
const DEFAULT_VIEWERS = ["MAP", "THREED"];

// Right-band tools contributed by the plugins enabled for the scope
// (useRightPanelTools "contextual" shape), one per tool surface of their
// manifest. Always available in the plugin's own module.
export default function usePluginTools() {
  // data

  const enabledPlugins = useEnabledPlugins();

  // main

  return useMemo(
    () =>
      enabledPlugins.flatMap(({ plugin, manifest }) =>
        (manifest?.tools ?? []).map((tool) => {
          const Icon = getModuleIconComponent(
            tool.iconKey ?? plugin.iconKey,
            "engineering"
          );
          return {
            key: getPluginToolKey(plugin.key, tool.key),
            label: tool.label,
            icon: <Icon />,
            viewers: [
              ...(tool.viewers ?? DEFAULT_VIEWERS),
              getPluginModuleKey(plugin.key),
            ],
            contextual: true,
            isPluginTool: true,
          };
        })
      ),
    [enabledPlugins]
  );
}
