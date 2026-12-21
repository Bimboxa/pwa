import { createSlice } from "@reduxjs/toolkit";

import demoMap from "./data/demoMap";
import getItemsByKey from "Features/misc/utils/getItemsByKey";

const baseMapsInitialState = {
  baseMapsById: null,
  //
  baseMapsMap: { demo: demoMap },
  baseMapsUpdatedAt: null,
  //
  selectedBaseMapId: null,
  isCreatingBaseMap: false,
  editedBaseMap: null,
  // One-shot request to open PanelBaseMapProperties (right panel) on a
  // specific subview (e.g. "position3d" from the left panel's Position 3D
  // section) — consumed and cleared by the panel.
  propertiesRequestedView: null,
  // Base map whose PRINT ZONE is the selection target (sheet frame / sheet
  // label click in the editor, or the « Zone d'impression » sub-panel
  // open), not just the base map itself: the only state in which the image
  // can be dragged / resized on the sheet (PrintZoneLayer). null otherwise.
  printZoneFocusedBaseMapId: null,
  // « Vue impression » of the 2D editors: dashed sheet of the print zone
  // (PrintZoneLayer) + px / pt sizes in page points (usePxSizing). On by
  // default, toggled from the bottom bar or the base map properties panel.
  showPrintZone: true,
  // Base maps imported from a vector file (Features/vectorImport) whose
  // vectors are hidden: toggled from the base maps list. Session state.
  hiddenVectorsBaseMapIds: [],
  // Layers of the source file hidden per base map, once the user touched
  // them: { [baseMapId]: [layerName] }. No entry = the layers hidden in the
  // import dialog (vectorImport/utils/getHiddenVectorLayerNames).
  hiddenVectorLayerNamesById: {},
  // Point picked by the « Altitude d'un point du fond de plan » command
  // (Features/baseMapPointHeight), waiting for its dialog:
  // { baseMapId, worldY } (worldY: current absolute altitude, m) or null.
  baseMapPointHeightPick: null,
  // Enhanced image results (background fetch results)
  enhancedImageResults: {}, // { [baseMapId]: { blob, objectUrl, completedAt } }
  enhancedImageErrors: {}, // { [baseMapId]: { error, failedAt } }
  enhancingBaseMapIds: {}, // { [baseMapId]: {transformId, isEnhancing} } - tracks which baseMaps are currently being enhanced
};

export const baseMapsSlice = createSlice({
  name: "baseMaps",
  initialState: baseMapsInitialState,
  reducers: {
    setBaseMapsById: (state, action) => {
      const baseMaps = action.payload;
      state.baseMapsById = getItemsByKey(baseMaps, "id");
    },
    //
    triggerBaseMapsUpdate: (state) => {
      state.baseMapsUpdatedAt = Date.now();
    },
    toggleBaseMapVectorsHidden: (state, action) => {
      const id = action.payload;
      const i = state.hiddenVectorsBaseMapIds.indexOf(id);
      if (i === -1) state.hiddenVectorsBaseMapIds.push(id);
      else state.hiddenVectorsBaseMapIds.splice(i, 1);
    },
    // { baseMapId, names }
    setBaseMapHiddenVectorLayerNames: (state, action) => {
      const { baseMapId, names } = action.payload;
      state.hiddenVectorLayerNamesById[baseMapId] = names ?? [];
    },
    setBaseMapPointHeightPick: (state, action) => {
      state.baseMapPointHeightPick = action.payload ?? null;
    },
    //
    setSelectedBaseMapId: (state, action) => {
      state.selectedBaseMapId = action.payload;
    },
    setIsCreatingBaseMap: (state, action) => {
      state.isCreatingBaseMap = action.payload;
    },
    setEditedBaseMap: (state, action) => {
      state.editedBaseMap = action.payload;
    },
    setPropertiesRequestedView: (state, action) => {
      state.propertiesRequestedView = action.payload;
    },
    setPrintZoneFocusedBaseMapId: (state, action) => {
      state.printZoneFocusedBaseMapId = action.payload ?? null;
    },
    setShowPrintZone: (state, action) => {
      state.showPrintZone = Boolean(action.payload);
    },
    setEnhancedImageResult: (state, action) => {
      const { baseMapId, blob, objectUrl, completedAt } = action.payload;
      state.enhancedImageResults[baseMapId] = {
        blob,
        objectUrl,
        completedAt,
      };
      // Clear any previous error for this baseMap
      delete state.enhancedImageErrors[baseMapId];
      // Clear loading state
      delete state.enhancingBaseMapIds[baseMapId];
    },
    setEnhancedImageError: (state, action) => {
      const { baseMapId, error, failedAt } = action.payload;
      state.enhancedImageErrors[baseMapId] = { error, failedAt };
      // Clear loading state
      delete state.enhancingBaseMapIds[baseMapId];
    },
    setEnhancingBaseMap: (state, action) => {
      const { baseMapId, isEnhancing, transformId } = action.payload;
      if (isEnhancing) {
        // clean
        delete state.enhancedImageResults[baseMapId];
        delete state.enhancedImageErrors[baseMapId];
        if (state.enhancedImageResults[baseMapId]?.objectUrl) {
          URL.revokeObjectURL(state.enhancedImageResults[baseMapId].objectUrl);
        }

        // update
        state.enhancingBaseMapIds[baseMapId] = {
          isEnhancing: true,
          transformId,
        };
      } else {
        delete state.enhancingBaseMapIds[baseMapId];
      }
    },
    clearEnhancedImageResult: (state, action) => {
      const baseMapId = action.payload;
      if (state.enhancedImageResults[baseMapId]?.objectUrl) {
        URL.revokeObjectURL(state.enhancedImageResults[baseMapId].objectUrl);
      }
      delete state.enhancedImageResults[baseMapId];
      delete state.enhancedImageErrors[baseMapId];
    },
  },
  extraReducers: (builder) => {
    // Switching the MAIN baseMap drops the properties-panel override (set by
    // clicking a baseMap plane in the 3D viewer) so useSelectedBaseMap
    // consumers fall back to the new main baseMap. Matched by type string to
    // avoid importing mapEditorSlice.
    builder.addMatcher(
      (action) => action.type === "mapEditors/setSelectedMainBaseMapId",
      (state) => {
        state.selectedBaseMapId = null;
      }
    );
  },
});

export const {
  setBaseMapsById,
  //
  setSelectedBaseMapId,
  triggerBaseMapsUpdate,
  toggleBaseMapVectorsHidden,
  setBaseMapHiddenVectorLayerNames,
  setBaseMapPointHeightPick,
  //
  createMap,
  updateMap,
  //
  setIsCreatingBaseMap,
  setEditedBaseMap,
  setPropertiesRequestedView,
  setPrintZoneFocusedBaseMapId,
  setShowPrintZone,
  //
  setEnhancedImageResult,
  setEnhancedImageError,
  clearEnhancedImageResult,
  setEnhancingBaseMap,
} = baseMapsSlice.actions;

export default baseMapsSlice.reducer;
