import { createSlice } from "@reduxjs/toolkit";

// « Révolution » command of the 3D editor (REVOLVE): the selected POLYLINE
// is revolved around an axis — a clicked point plus a direction — and becomes
// a baked mesh (isMesh3d), with no link left to the profile
// (RevolveOverlayThreed).
//
// Redux holds the parameters the drawing helper edits; the clicked points
// live in revolveSessionStore (no render per click outside the helper).
//
// axisMode: "X" / "Y" / "Z" = axis of the user frame through the clicked
// point; "OTHER" = direction given by a second click.
// angleMode: 90 / 180 / 360, or "OTHER" = customAngleText (degrees, typed).
export const REVOLVE_AXIS_MODES = ["X", "Y", "Z", "OTHER"];
export const REVOLVE_ANGLE_MODES = [90, 180, 360, "OTHER"];

const initialState = {
  active: false,
  annotationId: null,
  axisMode: "Z",
  angleMode: 360,
  // kept from one run to the next
  customAngleText: "45",
};

const next = (values, value) =>
  values[(values.indexOf(value) + 1) % values.length];

const revolveSlice = createSlice({
  name: "revolve",
  initialState,
  reducers: {
    startRevolve(state, action) {
      state.active = true;
      state.annotationId = action.payload ?? null;
      state.axisMode = "Z";
      state.angleMode = 360;
    },
    stopRevolve(state) {
      state.active = false;
      state.annotationId = null;
    },
    setRevolveAxisMode(state, action) {
      if (REVOLVE_AXIS_MODES.includes(action.payload)) {
        state.axisMode = action.payload;
      }
    },
    setRevolveAngleMode(state, action) {
      if (REVOLVE_ANGLE_MODES.includes(action.payload)) {
        state.angleMode = action.payload;
      }
    },
    cycleRevolveAngleMode(state) {
      state.angleMode = next(REVOLVE_ANGLE_MODES, state.angleMode);
    },
    setRevolveCustomAngleText(state, action) {
      state.customAngleText = String(action.payload ?? "");
    },
  },
  extraReducers: (builder) => {
    // The command never survives a change of main base map, scope, project,
    // module or 2D / 3D editor, nor another tool being armed (a 2D draw, a
    // base map placement, or any 3D tool mode). Matched by type string: no
    // slice import cycle.
    builder.addMatcher(
      (action) =>
        action.type === "mapEditors/setSelectedMainBaseMapId" ||
        action.type === "scopes/setSelectedScopeId" ||
        action.type === "projects/setSelectedProjectId" ||
        action.type === "viewers/setSelectedViewerKey" ||
        action.type === "viewers/setModuleEditorKey" ||
        action.type ===
          "sectionBaseMapPlacement/startSectionBaseMapPlacement" ||
        action.type === "blankBaseMapPlacement/startBlankBaseMapPlacement" ||
        action.type === "rectOpening/startRectOpening" ||
        (action.type === "mapEditors/setEnabledDrawingMode" &&
          Boolean(action.payload)) ||
        (typeof action.type === "string" &&
          action.type.startsWith("threedEditor/set") &&
          action.type.endsWith("ModeActive") &&
          Boolean(action.payload)),
      (state) => {
        state.active = false;
        state.annotationId = null;
      }
    );
  },
});

export const {
  startRevolve,
  stopRevolve,
  setRevolveAxisMode,
  setRevolveAngleMode,
  cycleRevolveAngleMode,
  setRevolveCustomAngleText,
} = revolveSlice.actions;

export const selectRevolve = (s) => s.revolve;
export const selectIsRevolveActive = (s) => Boolean(s.revolve?.active);

// The sweep angle in degrees, within [-360, 360]; null when the typed value
// is not a usable angle (empty, zero, not a number).
export function getRevolveAngleDeg({ angleMode, customAngleText }) {
  if (angleMode !== "OTHER") return Number(angleMode) || null;
  const value = Number(String(customAngleText ?? "").replace(",", "."));
  if (!Number.isFinite(value) || value === 0) return null;
  return Math.max(-360, Math.min(360, value));
}

export default revolveSlice.reducer;
