// Reference points (« Points de repère »): named landmarks of a scope,
// stored in absolute world coordinates. See docs/referencePoints/README.md.

// Item type in the shared selection slice ({ id: <point id>, type }).
export const REFERENCE_POINT_ITEM_TYPE = "REFERENCE_POINT";

// mapEditor.enabledDrawingMode of the 2D placement tool (a ONE_CLICK tool).
export const REFERENCE_POINT_DRAWING_MODE = "REFERENCE_POINT";

// Id of the pseudo annotation that carries the projected points to the 2D
// snap engine (getBestSnap `_snapPoints`).
export const REFERENCE_POINTS_SNAP_ID = "__REFERENCE_POINTS__";

export const REFERENCE_POINT_NAME_PREFIX = "R";

export const REFERENCE_POINT_KIND_LABEL = "Point de repère";

// Drawing: thin lines, "precision instrument" look. Screen px.
export const REFERENCE_POINT_STYLE = Object.freeze({
  color: "#d81b60",
  selectedColor: "#1565c0",
  ringRadius: 6,
  armLength: 13, // from the centre to the tip of each cross arm
  strokeWidth: 1,
  labelFontSize: 11,
  hitRadius: 10,
});

// Focus button of the « Points de repère » list (3D viewer): distance kept
// between the camera and the point, in metres.
export const REFERENCE_POINT_FOCUS_DISTANCE_M = 2;
