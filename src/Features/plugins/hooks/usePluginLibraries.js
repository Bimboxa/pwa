import { useMemo } from "react";

import { useSelector } from "react-redux";

import usePluginManifests from "./usePluginManifests";

import { getPluginModuleKey } from "../utils/pluginKeys";
import { selectPluginItems } from "../utils/selectPlugins";

// Annotation listings the given plugin modules bring with them, as the
// libraries of the Krto creation recap: [{ key, name, templates }], one per
// listing of the `contributes` catalogue of each plugin's manifest. Preview only — the
// plugin creates the listing itself the first time it runs in the scope.
export default function usePluginLibraries(pluginModuleKeys) {
  // data

  const items = useSelector(selectPluginItems);
  const manifests = usePluginManifests();

  // main

  return useMemo(() => {
    const keys = Array.isArray(pluginModuleKeys) ? pluginModuleKeys : [];
    return items
      .filter((item) => keys.includes(getPluginModuleKey(item.key)))
      .flatMap((item) =>
        (manifests[item.key]?.listings ?? []).map((listing) => ({
          key: `${getPluginModuleKey(item.key)}:${listing.key}`,
          name: listing.label ?? item.label ?? item.key,
          templates: listing.templates.map((template) => ({
            label: template.label,
            ...(template.group && {
              group: template.group,
              groupLabel: template.group,
            }),
            type: template.type,
            drawingShape: template.type,
            fillColor: template.color,
            strokeColor: template.color,
            fillOpacity: 0.3,
            closeLine: template.type === "POLYGON",
          })),
        }))
      )
      .filter((library) => library.templates.length > 0);
  }, [pluginModuleKeys, items, manifests]);
}
