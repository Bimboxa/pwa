import { useCallback } from "react";

import { useDispatch, useStore } from "react-redux";

import { setInstalledPluginItems } from "../pluginsSlice";

import { saveInstalledPluginItems } from "../services/installedPluginsStorage";
import { sanitizeInstalledPluginItem } from "../utils/parsePluginInstallManifest";
import { selectInstalledPluginItems } from "../utils/selectPlugins";

// Install / update / remove a plugin of this device. Each action returns
// true when the change was kept (store + device storage).
export default function useInstalledPluginActions() {
  const dispatch = useDispatch();
  const store = useStore();

  const commit = useCallback(
    (items) => {
      if (!saveInstalledPluginItems(items)) return false;
      dispatch(setInstalledPluginItems(items));
      return true;
    },
    [dispatch]
  );

  // Adds the plugin, or replaces the installed one with the same key.
  const installPlugin = useCallback(
    (draft) => {
      const item = sanitizeInstalledPluginItem({
        ...draft,
        installedAt: new Date().toISOString(),
      });
      if (!item) return false;
      const current = selectInstalledPluginItems(store.getState());
      const index = current.findIndex((i) => i.key === item.key);
      const next =
        index === -1
          ? [...current, item]
          : current.map((i, idx) => (idx === index ? item : i));
      return commit(next);
    },
    [store, commit]
  );

  const removePlugin = useCallback(
    (pluginKey) =>
      commit(
        selectInstalledPluginItems(store.getState()).filter(
          (i) => i.key !== pluginKey
        )
      ),
    [store, commit]
  );

  return { installPlugin, removePlugin };
}
