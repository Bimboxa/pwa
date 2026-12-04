import { useMemo } from "react";

import { useSelector } from "react-redux";

import { getModuleIconComponent } from "Features/viewers/data/moduleIconsMap";

import theme from "Styles/theme";

import { getPluginModuleKey } from "../utils/pluginKeys";
import { selectPluginItems } from "../utils/selectPlugins";

// Left-band module entries of the declared plugins (useViewers catalog
// shape), one per plugin. `isPlugin` routes the per-scope activation to the
// opt-in list (scopeConfigs.enabledPluginModuleKeys) instead of the
// disabled-form list of the built-in modules.
export default function usePluginModules() {
  // data

  const items = useSelector(selectPluginItems);

  // main

  return useMemo(
    () =>
      items
        .filter((item) => item?.key && item?.url)
        .map((item) => {
          const Icon = getModuleIconComponent(item.iconKey, "engineering");
          const label = item.label ?? item.key;
          return {
            key: getPluginModuleKey(item.key),
            label,
            shortLabel: item.shortLabel ?? label,
            icon: <Icon />,
            bgcolor: theme.palette.viewers.plugins,
            isPlugin: true,
          };
        }),
    [items]
  );
}
