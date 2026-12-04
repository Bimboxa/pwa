import { createSlice } from "@reduxjs/toolkit";

import {
  loadReferencePointsSettings,
  saveReferencePointsSettings,
} from "./services/referencePointsLocalStorage";

const persisted = loadReferencePointsSettings();

// UI state of the reference points (« Points de repère »). The points
// themselves live in Dexie (db.referencePoints, useReferencePoints).
const initialState = {
  // Shown in both editors (and snappable) — device preference.
  visible: persisted.visible,
};

const referencePointsSlice = createSlice({
  name: "referencePoints",
  initialState,
  reducers: {
    setReferencePointsVisible: (state, action) => {
      state.visible = Boolean(action.payload);
      saveReferencePointsSettings({ visible: state.visible });
    },
  },
});

export const { setReferencePointsVisible } = referencePointsSlice.actions;

export default referencePointsSlice.reducer;
