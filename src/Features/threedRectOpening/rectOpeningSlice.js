import { createSlice } from "@reduxjs/toolkit";

import { NORMAL_AXES } from "Features/threedDrawing/constants/normalAxes";

// « Ouverture rectangulaire » command of the 3D editor (RECT_OPENING): a
// rectangular opening follows the cursor, glued on the face under it, shown
// in pulsing neon green; a click / Space carves it for good out of every
// annotation it goes through (RectOpeningOverlayThreed).
//
// Redux holds the parameters the drawing helper mirrors; the pose under the
// cursor is local to the overlay (no render per pointer move).
//
// width / height / depth: metres. width and height lie in the opening plane,
// depth runs along the plane normal, centred on the cursor point.
// rotated: quarter turn in the plane — the width runs along the plane's
// vertical instead of its horizontal.
// normalAxis: axis of the user frame the opening plane is normal to, or
// "AUTO": the face detected under the cursor decides (NORMAL_AXES, shared
// with the blank page placement).
// anchor: the point of the rectangle held by the cursor (RECT_OPENING_ANCHORS).
// editing: the dimension being typed — { field, text } — or null.
export { NORMAL_AXES };

// Cycled by A: the centre, then the middle of each side (no corner).
export const RECT_OPENING_ANCHORS = [
  "CENTER",
  "BOTTOM",
  "RIGHT",
  "TOP",
  "LEFT",
];

export const RECT_OPENING_FIELDS = ["width", "height", "depth"];

const MAX_EDIT_LENGTH = 10;

const initialState = {
  active: false,
  // kept from one run to the next
  width: 1,
  height: 1,
  depth: 0.3,
  rotated: false,
  anchor: "CENTER",
  normalAxis: "AUTO",
  editing: null,
};

const next = (values, value) =>
  values[(values.indexOf(value) + 1) % values.length];

// A typed length in metres ("1,2" or "1.2"); null when it is not a usable
// one (empty, zero, negative, not a number).
export function parseRectOpeningLength(text) {
  const value = Number(
    String(text ?? "")
      .trim()
      .replace(",", ".")
  );
  return Number.isFinite(value) && value > 0 ? value : null;
}

function applyEditing(state) {
  const { editing } = state;
  state.editing = null;
  if (!editing) return;
  const value = parseRectOpeningLength(editing.text);
  if (value !== null) state[editing.field] = value;
}

const rectOpeningSlice = createSlice({
  name: "rectOpening",
  initialState,
  reducers: {
    startRectOpening(state) {
      state.active = true;
      state.normalAxis = "AUTO";
      state.editing = null;
    },
    stopRectOpening(state) {
      state.active = false;
      state.editing = null;
    },
    toggleRectOpeningRotated(state) {
      state.rotated = !state.rotated;
    },
    cycleRectOpeningNormalAxis(state) {
      state.normalAxis = next(NORMAL_AXES, state.normalAxis);
    },
    cycleRectOpeningAnchor(state) {
      state.anchor = next(RECT_OPENING_ANCHORS, state.anchor);
    },
    setRectOpeningParams(state, action) {
      const params = action.payload ?? {};
      if (NORMAL_AXES.includes(params.normalAxis)) {
        state.normalAxis = params.normalAxis;
      }
      if (RECT_OPENING_ANCHORS.includes(params.anchor)) {
        state.anchor = params.anchor;
      }
      if (typeof params.rotated === "boolean") state.rotated = params.rotated;
    },
    // Starts typing a dimension; the one being typed is applied first.
    startRectOpeningEdit(state, action) {
      const field = action.payload;
      if (!RECT_OPENING_FIELDS.includes(field)) return;
      applyEditing(state);
      state.editing = { field, text: "" };
    },
    setRectOpeningEditText(state, action) {
      if (!state.editing) return;
      state.editing.text = String(action.payload ?? "")
        .replace(/[^0-9.,]/g, "")
        .slice(0, MAX_EDIT_LENGTH);
    },
    appendRectOpeningEditChar(state, action) {
      if (!state.editing) return;
      const char = String(action.payload ?? "");
      if (!/^[0-9.,]$/.test(char)) return;
      if (state.editing.text.length >= MAX_EDIT_LENGTH) return;
      state.editing.text += char;
    },
    backspaceRectOpeningEdit(state) {
      if (!state.editing) return;
      state.editing.text = state.editing.text.slice(0, -1);
    },
    // Applies the typed value (an unusable one leaves the dimension as it is).
    commitRectOpeningEdit(state) {
      applyEditing(state);
    },
    cancelRectOpeningEdit(state) {
      state.editing = null;
    },
  },
  extraReducers: (builder) => {
    // The tool never survives a change of main base map, scope, project,
    // module or 2D / 3D editor, nor another tool being armed (a 2D draw, a
    // base map placement, « Révolution », or any 3D tool mode). Matched by
    // type string: no slice import cycle.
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
        action.type === "revolve/startRevolve" ||
        (action.type === "mapEditors/setEnabledDrawingMode" &&
          Boolean(action.payload)) ||
        (typeof action.type === "string" &&
          action.type.startsWith("threedEditor/set") &&
          action.type.endsWith("ModeActive") &&
          Boolean(action.payload)),
      (state) => {
        state.active = false;
        state.editing = null;
      }
    );
  },
});

export const {
  startRectOpening,
  stopRectOpening,
  toggleRectOpeningRotated,
  cycleRectOpeningNormalAxis,
  cycleRectOpeningAnchor,
  setRectOpeningParams,
  startRectOpeningEdit,
  setRectOpeningEditText,
  appendRectOpeningEditChar,
  backspaceRectOpeningEdit,
  commitRectOpeningEdit,
  cancelRectOpeningEdit,
} = rectOpeningSlice.actions;

export const selectRectOpening = (s) => s.rectOpening;
export const selectIsRectOpeningActive = (s) => Boolean(s.rectOpening?.active);

export default rectOpeningSlice.reducer;
