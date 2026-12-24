import { createSlice } from "@reduxjs/toolkit";

import { loadInstalledPluginItems } from "./services/installedPluginsStorage";

// Plugins installed on this device (Configuration > Plugins), beside the
// ones the org appConfig declares. Written through useInstalledPluginActions
// only, which keeps the device storage in step.
const pluginsSlice = createSlice({
  name: "plugins",
  initialState: {
    installedItems: loadInstalledPluginItems(),
  },
  reducers: {
    setInstalledPluginItems: (state, action) => {
      state.installedItems = action.payload ?? [];
    },
  },
});

export const { setInstalledPluginItems } = pluginsSlice.actions;

export default pluginsSlice.reducer;
