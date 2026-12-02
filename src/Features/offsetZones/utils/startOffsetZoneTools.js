import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import {
  setEnabledDrawingMode,
  setSmartDetectEnabled,
} from "Features/mapEditor/mapEditorSlice";
import { setShowSectionLines } from "Features/popperMapListings/popperMapListingsSlice";

import { getDrawingToolByKey } from "Features/mapEditor/constants/drawingTools.jsx";

import { OFFSET_ZONE_COLOR } from "./offsetZonePredicates";

// Draft and arming of an offset zone ("zone décalée"): a template-less,
// listing-less POLYGON flagged `isOffsetZone`, drawn on the current base map
// (see offsetZonePredicates) click by click (default) or as a rectangle.
const TOOL_KEY = "POLYGON_CLICK";
const TOOL_KEYS = [TOOL_KEY, "POLYGON_RECTANGLE"];

// Drawing tools offered while a zone draft is armed: the draft carries no
// `drawingShape`, so the drawing toolbar and the tool hotkeys (Tab, L / R)
// read their group here.
export function getOffsetZoneDrawingTools() {
  return TOOL_KEYS.map(getDrawingToolByKey).filter(Boolean);
}

export function buildOffsetZoneDraft() {
  return {
    type: "POLYGON",
    isOffsetZone: true,
    fillColor: OFFSET_ZONE_COLOR,
    fillOpacity: 0.2,
    strokeColor: OFFSET_ZONE_COLOR,
    zoneOffset: 0,
  };
}

/** Arms the drawing of a new offset zone on the current base map. */
export function startDrawOffsetZone(dispatch) {
  const tool = getDrawingToolByKey(TOOL_KEY);
  if (!tool) return;
  // A zone drawn while the shared "Traits de coupe" switch is off would
  // vanish at commit: the tool turns the switch back on.
  dispatch(setShowSectionLines(true));
  dispatch(setNewAnnotation(buildOffsetZoneDraft()));
  dispatch(setEnabledDrawingMode(tool.drawingMode ?? tool.key));
  // The zone is a mask of the image: never glued on the detected segments.
  dispatch(setSmartDetectEnabled(false));
}

/** Disarms the offset zone draw. */
export function stopOffsetZoneTools(dispatch) {
  dispatch(setEnabledDrawingMode(null));
  dispatch(setNewAnnotation({}));
}
