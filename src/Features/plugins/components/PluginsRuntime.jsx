import { useEffect } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setModuleEditorKey } from "Features/viewers/viewersSlice";

import PluginFrame from "./PluginFrame";

import useEnabledPlugins from "../hooks/useEnabledPlugins";
import usePluginCalepinageSync from "../hooks/usePluginCalepinageSync";
import { getPluginModuleKey } from "../utils/pluginKeys";

// Runs for the plugins enabled in the opened scope, whatever module is
// displayed (renders nothing visible):
// - their "background" surface: a page with no screen that keeps the
//   plugin's results up to date while the user draws and edits hypotheses;
// - the default display of a plugin module: docked beside the plan as soon
//   as its manifest offers a "panel" surface;
// - the "Calepinage" of the annotations a plugin coupled to its fields.
export default function PluginsRuntime() {
  const dispatch = useDispatch();

  // data

  const enabledPlugins = useEnabledPlugins();
  const editorKeyByModule = useSelector((s) => s.viewers.editorKeyByModule);

  // the layout lines derived from the plugins' coupling rules
  usePluginCalepinageSync({ enabled: enabledPlugins.length > 0 });

  // effects

  useEffect(() => {
    enabledPlugins.forEach(({ plugin, manifest }) => {
      const moduleKey = getPluginModuleKey(plugin.key);
      if (manifest?.panel && !editorKeyByModule?.[moduleKey]) {
        dispatch(setModuleEditorKey({ moduleKey, editorKey: "MAP" }));
      }
    });
  }, [enabledPlugins, editorKeyByModule, dispatch]);

  // render

  return enabledPlugins
    .filter(({ manifest }) => manifest?.background)
    .map(({ plugin, manifest }) => (
      <PluginFrame
        key={plugin.key}
        plugin={plugin}
        surface={{ kind: "background", url: manifest.background.url }}
      />
    ));
}
