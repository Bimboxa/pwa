import { createSlice } from "@reduxjs/toolkit";
import theme from "Styles/theme";

//import demoMarker from "./data/demoMarker";

const baseMapEditorInitialState = {
  selectedTab: "INFO", // INFO, TOOLS, ANNOTATIONS
  //
  grayLevelThreshold: 255, // 255 = on laisse tout, 0 = on coupe tout
  // viewer
  displayedBaseMapListingId: null,
  collapsedListingIds: [],
  creatingInListingId: null,
  expandedBaseMapVersionIds: [], // baseMap IDs whose version lists are expanded
  // detail view (#312): baseMap whose detail (versions + Position 3D) is
  // open in the left panel. A stale id (deleted baseMap) resolves to
  // nothing and the tree renders.
  detailBaseMapId: null,
  // "Afficher les annotations" switch of the left panel: when ON, the
  // scope annotations show in the module's 2D / 3D editors (OFF = bare base
  // maps).
  showAnnotations: false,
  // versions
  selectedVersionId: null,
  hiddenVersionIds: [],
  versionTransformOverride: null, // { versionId, transform } during drag
  // version compare
  versionCompareEnabled: false,
  versionCompareId: null, // ID of version to compare against active
  // calibration
  isCalibrating: false,
  showCalibration: false,
  // Per-version calibration target positions (relative to image, 0..1)
  // { [versionId]: { red: {x, y}, green: {x, y} } }
  calibrationTargetsByVersionId: {},
  // Per-color target visibility, used by the "Position 3D" recalage panel to
  // show/hide and select which targets (1 or 2) drive the recalage. Both true
  // by default so the version-vs-version calibration UI is unaffected.
  calibrationTargetVisible: { red: true, green: true },
  // Calibration options: keep the scale of both images (the targets then only
  // give an anchor point + a rotation) and which target is that anchor
  // ("AUTO" = the leftmost one of the image to register | "RED" | "GREEN").
  calibrationKeepScale: false,
  calibrationAnchor: "AUTO",
};

export const baseMapEditorSlice = createSlice({
  name: "baseMapEditor",
  initialState: baseMapEditorInitialState,
  reducers: {
    setSelectedTab: (state, action) => {
      state.selectedTab = action.payload;
    },
    setGrayLevelThreshold: (state, action) => {
      state.grayLevelThreshold = action.payload;
    },
    // viewer
    setDisplayedBaseMapListingId: (state, action) => {
      state.displayedBaseMapListingId = action.payload;
    },
    setCreatingInListingId: (state, action) => {
      state.creatingInListingId = action.payload;
    },
    toggleListingCollapsed: (state, action) => {
      const id = action.payload;
      const idx = state.collapsedListingIds.indexOf(id);
      if (idx === -1) {
        state.collapsedListingIds.push(id);
      } else {
        state.collapsedListingIds.splice(idx, 1);
      }
    },
    toggleBaseMapVersionsExpanded: (state, action) => {
      const id = action.payload;
      const idx = state.expandedBaseMapVersionIds.indexOf(id);
      if (idx === -1) {
        state.expandedBaseMapVersionIds.push(id);
      } else {
        state.expandedBaseMapVersionIds.splice(idx, 1);
      }
    },
    // detail view
    setDetailBaseMapId: (state, action) => {
      state.detailBaseMapId = action.payload;
    },
    setShowAnnotations: (state, action) => {
      state.showAnnotations = action.payload;
    },
    // versions
    setSelectedVersionId: (state, action) => {
      state.selectedVersionId = action.payload;
    },
    setVersionTransformOverride: (state, action) => {
      state.versionTransformOverride = action.payload;
    },
    toggleVersionHidden: (state, action) => {
      const id = action.payload;
      const idx = state.hiddenVersionIds.indexOf(id);
      if (idx === -1) {
        state.hiddenVersionIds.push(id);
      } else {
        state.hiddenVersionIds.splice(idx, 1);
      }
    },
    setHiddenVersionIds: (state, action) => {
      state.hiddenVersionIds = action.payload;
    },
    // version compare
    setVersionCompareEnabled: (state, action) => {
      state.versionCompareEnabled = action.payload;
    },
    setVersionCompareId: (state, action) => {
      state.versionCompareId = action.payload;
    },
    resetVersionCompare: (state) => {
      state.versionCompareEnabled = false;
      state.versionCompareId = null;
      state.isCalibrating = false;
      state.showCalibration = false;
    },
    // calibration
    setIsCalibrating: (state, action) => {
      state.isCalibrating = action.payload;
    },
    setShowCalibration: (state, action) => {
      state.showCalibration = action.payload;
    },
    setCalibrationTargets: (state, action) => {
      const { versionId, red, green } = action.payload;
      state.calibrationTargetsByVersionId[versionId] = { red, green };
    },
    setCalibrationKeepScale: (state, action) => {
      state.calibrationKeepScale = Boolean(action.payload);
    },
    setCalibrationAnchor: (state, action) => {
      state.calibrationAnchor = action.payload || "AUTO";
    },
    setCalibrationTargetVisible: (state, action) => {
      // { color: "red" | "green", visible: boolean }
      const { color, visible } = action.payload;
      state.calibrationTargetVisible[color] = visible;
    },
  },
});

export const {
  setSelectedTab,
  setGrayLevelThreshold,
  setDisplayedBaseMapListingId,
  setCreatingInListingId,
  toggleListingCollapsed,
  toggleBaseMapVersionsExpanded,
  setDetailBaseMapId,
  setShowAnnotations,
  setSelectedVersionId,
  setVersionTransformOverride,
  toggleVersionHidden,
  setHiddenVersionIds,
  setVersionCompareEnabled,
  setVersionCompareId,
  resetVersionCompare,
  setIsCalibrating,
  setShowCalibration,
  setCalibrationTargets,
  setCalibrationTargetVisible,
  setCalibrationKeepScale,
  setCalibrationAnchor,
} = baseMapEditorSlice.actions;

export default baseMapEditorSlice.reducer;
