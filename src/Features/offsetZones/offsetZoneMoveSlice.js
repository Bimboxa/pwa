import { createSlice } from "@reduxjs/toolkit";

// « Déplacer » (M) on an offset zone, 3D editor: the zone slides along the
// normal of its base map only. Two clicks (start point, then destination),
// or a value typed in the helper. See MoveOffsetZoneOverlayThreed.
const initialState = {
  active: false,
  zoneId: null,
  baseMapId: null,
  // shift of the zone when the tool was armed (meters) — restored on cancel
  startOffset: 0,
  // shift shown live (meters)
  liveOffset: 0,
  // first click done: the pointer now drives the shift
  grabbed: false,
};

const offsetZoneMoveSlice = createSlice({
  name: "offsetZoneMove",
  initialState,
  reducers: {
    startOffsetZoneMove: (state, action) => {
      const { zoneId, baseMapId, zoneOffset } = action.payload ?? {};
      if (!zoneId || !baseMapId) return;
      state.active = true;
      state.zoneId = zoneId;
      state.baseMapId = baseMapId;
      state.startOffset = zoneOffset || 0;
      state.liveOffset = zoneOffset || 0;
      state.grabbed = false;
    },
    setOffsetZoneMoveGrabbed: (state, action) => {
      state.grabbed = Boolean(action.payload);
    },
    setOffsetZoneMoveLiveOffset: (state, action) => {
      const value = Number(action.payload);
      if (Number.isFinite(value)) state.liveOffset = value;
    },
    stopOffsetZoneMove: () => initialState,
  },
});

export const {
  startOffsetZoneMove,
  setOffsetZoneMoveGrabbed,
  setOffsetZoneMoveLiveOffset,
  stopOffsetZoneMove,
} = offsetZoneMoveSlice.actions;

export const selectOffsetZoneMove = (state) => state.offsetZoneMove;
export const selectOffsetZoneMoveActive = (state) =>
  Boolean(state.offsetZoneMove?.active);

export default offsetZoneMoveSlice.reducer;
