import { createSlice } from "@reduxjs/toolkit";

import {
  ANNOTATIONS_DISPLAY_ALL,
  ANNOTATIONS_DISPLAY_CONNECTED,
} from "./constants/anchorNetworks";

// UI state of the anchor networks (« Réseaux de points d'ancrage »). The
// networks themselves live in Dexie (db.anchorNetworks, useAnchorNetworks).
// View toggles of the session.
const initialState = {
  // Networks drawn over the annotations (and snappable).
  visible: true,
  // « Annotations du réseau » display option: every annotation, or only the
  // ones connected to a network of the displayed base map.
  annotationsDisplay: ANNOTATIONS_DISPLAY_ALL,
};

const anchorNetworksSlice = createSlice({
  name: "anchorNetworks",
  initialState,
  reducers: {
    setAnchorNetworksVisible: (state, action) => {
      state.visible = Boolean(action.payload);
    },
    setAnchorNetworksAnnotationsDisplay: (state, action) => {
      state.annotationsDisplay =
        action.payload === ANNOTATIONS_DISPLAY_CONNECTED
          ? ANNOTATIONS_DISPLAY_CONNECTED
          : ANNOTATIONS_DISPLAY_ALL;
    },
  },
});

export const { setAnchorNetworksVisible, setAnchorNetworksAnnotationsDisplay } =
  anchorNetworksSlice.actions;

export const selectAnchorNetworksVisible = (state) =>
  state.anchorNetworks.visible;

// The filter only applies while the networks are shown.
export const selectShowConnectedAnnotationsOnly = (state) =>
  state.anchorNetworks.visible &&
  state.anchorNetworks.annotationsDisplay === ANNOTATIONS_DISPLAY_CONNECTED;

export default anchorNetworksSlice.reducer;
