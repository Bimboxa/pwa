import { createSlice } from "@reduxjs/toolkit";

// Session state of the base map traces of the 2D editor (a VERTICAL base map
// seen from above as a red line, see LayerBaseMapTraces2d):
//   - `breakpointsByBaseMapId`: points added on a trace that no offset zone
//     holds yet — normalized abscissas [0..1] of the base map image. The
//     edges of the offset bands are breakpoints too, derived from the zones.
//   - `selectedSegment`: the segment of the selected trace shown in
//     PopperBaseMapTraceSegment — { baseMapId, key, kind, zoneId, x0, x1 };
//   - `tracedBaseMapIds`: the base maps currently drawn as a trace by the
//     displayed 2D editor (mirror of useBaseMapTraces, read by the commands);
//   - `previewBaseMapIds`: the VERTICAL base maps the elevation view popper
//     can show in the displayed 2D editor — the ones crossing its main base
//     map (mirror of useBaseMapTracePreviewEntries, read by the commands);
//   - `flippedByBaseMapId`: base maps looked at from behind in the trace
//     preview popper (image mirrored) — a view option, the pose is untouched.
//   - `elevationViewPinned`: « Vue de l'élévation » command — the traces are
//     drawn (none while it is off) and the preview popper stays on screen,
//     on `lastPreviewBaseMapId` (the last base map whose trace was selected).
const initialState = {
  elevationViewPinned: false,
  lastPreviewBaseMapId: null,
  breakpointsByBaseMapId: {},
  selectedSegment: null,
  tracedBaseMapIds: [],
  previewBaseMapIds: [],
  flippedByBaseMapId: {},
};

const SAME = 1e-6;

const baseMapTracesSlice = createSlice({
  name: "baseMapTraces",
  initialState,
  reducers: {
    addTraceBreakpoint: (state, action) => {
      const { baseMapId, x } = action.payload;
      const list = state.breakpointsByBaseMapId[baseMapId] ?? [];
      if (list.some((v) => Math.abs(v - x) < SAME)) return;
      state.breakpointsByBaseMapId[baseMapId] = [...list, x].sort(
        (p, q) => p - q
      );
    },
    moveTraceBreakpoint: (state, action) => {
      const { baseMapId, fromX, toX } = action.payload;
      const list = state.breakpointsByBaseMapId[baseMapId] ?? [];
      state.breakpointsByBaseMapId[baseMapId] = list
        .map((v) => (Math.abs(v - fromX) < SAME ? toX : v))
        .sort((p, q) => p - q);
    },
    removeTraceBreakpoints: (state, action) => {
      const { baseMapId, xs } = action.payload;
      const list = state.breakpointsByBaseMapId[baseMapId] ?? [];
      state.breakpointsByBaseMapId[baseMapId] = list.filter(
        (v) => !xs.some((x) => Math.abs(v - x) < SAME)
      );
    },
    setSelectedTraceSegment: (state, action) => {
      state.selectedSegment = action.payload ?? null;
    },
    setElevationViewPinned: (state, action) => {
      state.elevationViewPinned = Boolean(action.payload);
    },
    setLastPreviewBaseMapId: (state, action) => {
      state.lastPreviewBaseMapId = action.payload ?? null;
    },
    toggleTraceFlipped: (state, action) => {
      const baseMapId = action.payload;
      if (state.flippedByBaseMapId[baseMapId]) {
        delete state.flippedByBaseMapId[baseMapId];
      } else {
        state.flippedByBaseMapId[baseMapId] = true;
      }
    },
    setTracedBaseMapIds: (state, action) => {
      state.tracedBaseMapIds = action.payload ?? [];
    },
    setPreviewBaseMapIds: (state, action) => {
      state.previewBaseMapIds = action.payload ?? [];
    },
  },
});

export const {
  addTraceBreakpoint,
  moveTraceBreakpoint,
  removeTraceBreakpoints,
  setSelectedTraceSegment,
  setTracedBaseMapIds,
  setPreviewBaseMapIds,
  toggleTraceFlipped,
  setElevationViewPinned,
  setLastPreviewBaseMapId,
} = baseMapTracesSlice.actions;

// The selected base map, when it is drawn as a trace in the 2D editor.
export const selectSelectedTraceBaseMapId = (state) => {
  const items = state.selection.selectedItems;
  if (items?.length !== 1 || items[0].type !== "BASE_MAP") return null;
  return state.baseMapTraces.tracedBaseMapIds.includes(items[0].id)
    ? items[0].id
    : null;
};

export default baseMapTracesSlice.reducer;
