import { createSlice } from "@reduxjs/toolkit";

import {
  FORMATS,
  SCALES,
  SIZES,
} from "Features/baseMaps/utils/getBlankBaseMapGeometry";
import { NORMAL_AXES } from "Features/threedDrawing/constants/normalAxes";

// « Ajouter un fond de plan (page blanche) » command of the 3D editor: a
// blank page follows the cursor — centred on the point snapped like the first
// point of a 3D drawing, glued on the plane detected under it — inside a
// blinking fluo green frame, and is created on click / Space
// (BlankBaseMapPlacementOverlayThreed).
//
// Redux holds the page parameters cycled by the shortcuts of the drawing
// helper; the pose under the cursor is local to the overlay (no render per
// pointer move).
//
// normalAxis: axis of the user frame the page is normal to — "Z" lays it
// flat, "X" / "Y" stand it up — or "AUTO": the plane detected under the
// cursor decides (NORMAL_AXES, shared with the 3D rectangle).
//
// clipping: the page is created as a 3D clipping plane (« Plan de coupe » of
// the base map panel, see baseMapClipping/utils/getBaseMapClipping3d.js)
// with the BLANK_BASE_MAP_CLIPPING_* depths, the cut armed right away.
export { NORMAL_AXES };

export const BLANK_BASE_MAP_CLIPPING_FRONT_M = 0;
export const BLANK_BASE_MAP_CLIPPING_BACK_M = 2.4;

const initialState = {
  active: false,
  // blank page parameters (same as DialogCreateBlankBaseMap), kept from one
  // run to the next
  size: "A3",
  format: "paysage",
  scale: 50,
  normalAxis: "AUTO",
  clipping: false,
};

const next = (values, value) =>
  values[(values.indexOf(value) + 1) % values.length];

const blankBaseMapPlacementSlice = createSlice({
  name: "blankBaseMapPlacement",
  initialState,
  reducers: {
    startBlankBaseMapPlacement(state) {
      state.active = true;
      state.normalAxis = "AUTO";
    },
    stopBlankBaseMapPlacement(state) {
      state.active = false;
    },
    cycleBlankBaseMapSize(state) {
      state.size = next(SIZES, state.size);
    },
    cycleBlankBaseMapFormat(state) {
      state.format = next(FORMATS, state.format);
    },
    cycleBlankBaseMapScale(state) {
      state.scale = next(SCALES, state.scale);
    },
    cycleBlankBaseMapNormalAxis(state) {
      state.normalAxis = next(NORMAL_AXES, state.normalAxis);
    },
    toggleBlankBaseMapClipping(state) {
      state.clipping = !state.clipping;
    },
    setBlankBaseMapPlacementParams(state, action) {
      const params = action.payload ?? {};
      ["size", "format", "scale", "normalAxis", "clipping"].forEach((key) => {
        if (params[key] !== undefined) state[key] = params[key];
      });
    },
  },
  extraReducers: (builder) => {
    // The placement never survives a change of main base map, scope, project,
    // module or 2D / 3D editor, nor another tool being armed (a 2D draw, or
    // any 3D tool mode). Matched by type string: no slice import cycle.
    builder.addMatcher(
      (action) =>
        action.type === "mapEditors/setSelectedMainBaseMapId" ||
        action.type === "scopes/setSelectedScopeId" ||
        action.type === "projects/setSelectedProjectId" ||
        action.type === "viewers/setSelectedViewerKey" ||
        action.type === "viewers/setModuleEditorKey" ||
        action.type ===
          "sectionBaseMapPlacement/startSectionBaseMapPlacement" ||
        action.type === "revolve/startRevolve" ||
        action.type === "rectOpening/startRectOpening" ||
        (action.type === "mapEditors/setEnabledDrawingMode" &&
          Boolean(action.payload)) ||
        (typeof action.type === "string" &&
          action.type.startsWith("threedEditor/set") &&
          action.type.endsWith("ModeActive") &&
          Boolean(action.payload)),
      (state) => {
        state.active = false;
      }
    );
  },
});

export const {
  startBlankBaseMapPlacement,
  stopBlankBaseMapPlacement,
  cycleBlankBaseMapSize,
  cycleBlankBaseMapFormat,
  cycleBlankBaseMapScale,
  cycleBlankBaseMapNormalAxis,
  toggleBlankBaseMapClipping,
  setBlankBaseMapPlacementParams,
} = blankBaseMapPlacementSlice.actions;

export const selectBlankBaseMapPlacement = (s) => s.blankBaseMapPlacement;
export const selectIsBlankBaseMapPlacementActive = (s) =>
  Boolean(s.blankBaseMapPlacement?.active);

export default blankBaseMapPlacementSlice.reducer;
