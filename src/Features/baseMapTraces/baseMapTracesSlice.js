import { createSlice } from "@reduxjs/toolkit";

// Session state of the base map traces of the 2D editor (a VERTICAL base map
// seen from above as a red line, see LayerBaseMapTraces2d):
//   - `breakpointsByBaseMapId`: points added on a trace that no offset zone
//     holds yet — normalized abscissas [0..1] of the base map image. The
//     edges of the offset bands are breakpoints too, derived from the zones.
//   - `selectedSegment`: the segment of the selected trace shown in
//     PopperBaseMapTraceSegment — { baseMapId, key, kind, zoneId, x0, x1 }.
const initialState = {
  breakpointsByBaseMapId: {},
  selectedSegment: null,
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
  },
});

export const {
  addTraceBreakpoint,
  moveTraceBreakpoint,
  removeTraceBreakpoints,
  setSelectedTraceSegment,
} = baseMapTracesSlice.actions;

export default baseMapTracesSlice.reducer;
