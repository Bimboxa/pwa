import { useSelector } from "react-redux";

import { Box, Paper, Typography } from "@mui/material";

import SEGMENT_DRAWING_MODES from "Features/mapEditor/constants/segmentDrawingModes";

import SectionRectangleDimsConstraint from "Features/annotations/components/SectionRectangleDimsConstraint";
import SectionSegmentLengthConstraint from "Features/annotations/components/SectionSegmentLengthConstraint";
import SectionCircleRadiusConstraint from "Features/annotations/components/SectionCircleRadiusConstraint";
import SectionFaceCutAxisConstraint from "Features/threedFaceCut/components/SectionFaceCutAxisConstraint";
import SectionRectangleOneClickConstraint from "Features/rectangles/components/SectionRectangleOneClickConstraint";

import { isRectangleOneClickPlacement } from "Features/rectangles/utils/rectanglePlacement";

// ---------------------------------------------------------------------------
// SectionDrawingConstraints — « Contraintes » card of the drawing helper
// (SectionDrawingHelperContent): the typed length / dimension constraints of
// the armed drawing mode — the rectangle sides (X / Y), the segment being
// drawn, the circle radius (disc and revolution axis, in 2D and 3D), the
// "Coupe face" axis cut distance, the RECTANGLE annotation placed in one click
// (X / Y, anchor held by the cursor, quarter turn). Each body reads the keyboard buffers the editors
// feed (mapEditor.rectXBuffer / rectYBuffer / constraintBuffer, …): nothing
// is typed here. Null when the armed mode has no constraint UI.
// ---------------------------------------------------------------------------

// Rectangle tools (behavior "RECTANGLE" in drawingTools): sides typed via
// X / Y (mapEditor.rectXBuffer / rectYBuffer).
const RECTANGLE_DRAWING_MODES = [
  "RECTANGLE",
  "POLYLINE_RECTANGLE",
  "POLYGON_RECTANGLE",
  "CUT_RECTANGLE",
  "FACE_CUT_RECTANGLE",
  // « Texturer une zone rectangulaire »: X / Y of the zone
  "RECTANGLE_FILL_ZONE",
  "REVOLUTION_AXIS_SECTION",
];

// "Coupe face" axis cuts (3D editor) — cut distance display + typed
// constraint.
const FACE_CUT_AXIS_DRAWING_MODES = [
  "FACE_CUT_HORIZONTAL",
  "FACE_CUT_VERTICAL",
];

// Center/radius circle modes — radius display + lock.
const CIRCLE_RADIUS_DRAWING_MODES = [
  "POLYLINE_CIRCLE_RADIUS",
  "POLYGON_CIRCLE_RADIUS",
  "REVOLUTION_AXIS_PLAN",
];

export default function SectionDrawingConstraints() {
  // strings

  const titleS = "Contraintes";

  // data

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const newAnnotationType = useSelector(
    (s) => s.annotations.newAnnotation?.type
  );

  // helpers

  const showRectangleOneClick = isRectangleOneClickPlacement(
    enabledDrawingMode,
    { type: newAnnotationType }
  );

  const showRectangleDims =
    RECTANGLE_DRAWING_MODES.includes(enabledDrawingMode);
  const showFaceCutAxis =
    FACE_CUT_AXIS_DRAWING_MODES.includes(enabledDrawingMode);
  const showSegmentLength = SEGMENT_DRAWING_MODES.includes(enabledDrawingMode);
  const showCircleRadius =
    CIRCLE_RADIUS_DRAWING_MODES.includes(enabledDrawingMode);
  // The 3D "Coupe face" rectangle is drawn in metres, whatever the scale of
  // the main base map.
  const rectangleUnit =
    enabledDrawingMode === "FACE_CUT_RECTANGLE" ? "m" : null;

  const body = showRectangleOneClick ? (
    <SectionRectangleOneClickConstraint />
  ) : showRectangleDims ? (
    <SectionRectangleDimsConstraint unit={rectangleUnit} />
  ) : showFaceCutAxis ? (
    <SectionFaceCutAxisConstraint />
  ) : showSegmentLength ? (
    <SectionSegmentLengthConstraint />
  ) : showCircleRadius ? (
    <SectionCircleRadiusConstraint />
  ) : null;

  // render

  if (!body) return null;

  return (
    <Paper
      variant="outlined"
      sx={{ p: 1, borderRadius: 1, bgcolor: "background.paper" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.75 }}>
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            fontSize: "0.7rem",
            textTransform: "uppercase",
            color: "text.secondary",
            letterSpacing: 0.5,
            flex: 1,
          }}
        >
          {titleS}
        </Typography>
      </Box>
      {body}
    </Paper>
  );
}
