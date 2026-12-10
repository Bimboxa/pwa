import { createSlice } from "@reduxjs/toolkit";

import {
  loadScaleFigureSettings,
  saveScaleFigureSettings,
} from "./services/scaleFigureLocalStorage";

// Scale figure (« Personnage » command of the commands toolbar), to read the
// human scale: in the 3D editor a flat cut-out character standing in the
// scene and always facing the camera, in the 2D editor a round avatar where
// it stands (horizontal base maps). A view helper of the device
// (localStorage), NOT an annotation: nothing is written to the database.
// - enabled: figure shown.
// - figureKey: key of the chosen outfit among
//   appConfig.features.scaleFigures.items (null = the first one).
// - positionByScopeId: world position [x, y, z] of the feet, per scope
//   (missing = origin of the user frame).
// - sectionViewVisible: in the 2D editor, the popper showing the nearest
//   VERTICAL base map as the figure sees it (PopperScaleFigureSectionView)
//   is shown — off by default, switched from the menu of the command or
//   closed from the popper itself.
// Rendered by threedEditor/js/ScaleFigureManager (3D) and
// LayerScaleFigure2d (2D), moved with the 3D « Déplacer » tool
// (threedAnnotationMove).
const NO_SCOPE_KEY = "_";

const persisted = loadScaleFigureSettings();

const initialState = {
  enabled: persisted.enabled,
  figureKey: persisted.figureKey,
  positionByScopeId: persisted.positionByScopeId,
  sectionViewVisible: persisted.sectionViewVisible,
};

const scaleFigureSlice = createSlice({
  name: "scaleFigure",
  initialState,
  reducers: {
    setScaleFigureEnabled: (state, action) => {
      state.enabled = Boolean(action.payload);
      saveScaleFigureSettings({ enabled: state.enabled });
    },
    setScaleFigureKey: (state, action) => {
      state.figureKey = action.payload ?? null;
      saveScaleFigureSettings({ figureKey: state.figureKey });
    },
    setScaleFigureSectionViewVisible: (state, action) => {
      state.sectionViewVisible = Boolean(action.payload);
      saveScaleFigureSettings({
        sectionViewVisible: state.sectionViewVisible,
      });
    },
    // payload: { scopeId, position: [x, y, z] } (world metres).
    setScaleFigurePosition: (state, action) => {
      const { scopeId, position } = action.payload ?? {};
      if (!Array.isArray(position) || position.length !== 3) return;
      if (!position.every((n) => Number.isFinite(n))) return;
      state.positionByScopeId[scopeId ?? NO_SCOPE_KEY] = position;
      saveScaleFigureSettings({ positionByScopeId: state.positionByScopeId });
    },
  },
});

export const {
  setScaleFigureEnabled,
  setScaleFigureKey,
  setScaleFigurePosition,
  setScaleFigureSectionViewVisible,
} = scaleFigureSlice.actions;

// World position of the figure for a scope, null when never moved.
export const selectScaleFigurePosition = (state, scopeId) =>
  state.scaleFigure.positionByScopeId[scopeId ?? NO_SCOPE_KEY] ?? null;

export default scaleFigureSlice.reducer;
