import { useDispatch, useSelector } from "react-redux";

import { setFreehandDetectArcs, setFreehandShape } from "../mapEditorSlice";

import {
  Box,
  SvgIcon,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import { FREEHAND_SHAPES } from "../constants/freehandDrawingMode";

// label + icon path (24 x 24) of each shape the trace can be converted to
const SHAPES = {
  SQUARE: { label: "Carré", path: "M 5 5 H 19 V 19 H 5 Z" },
  CIRCLE: {
    label: "Rond",
    path: "M 12 4 A 8 8 0 1 0 12 20 A 8 8 0 1 0 12 4",
  },
  RECTANGLE: { label: "Rectangle", path: "M 3 7 H 21 V 17 H 3 Z" },
  POLYLINE: { label: "Polyligne", path: "M 3 17 L 8 7.5 L 13 15.5 L 21 6" },
};

// Options of the « Dessin libre » drawing tools, shown in the drawing
// helper: the shape the trace becomes at the commit (toggle buttons, F
// cycles them then none — mapEditor.freehandShape). No button on: the trace
// is kept as drawn. « Détection des arcs » (mapEditor.freehandDetectArcs,
// polyline only): its curved runs become circular arcs.
export default function SectionFreehandOptions() {
  // strings

  const titleS = "Forme";
  const noShapeS = "Aucune forme : le tracé est conservé tel que dessiné.";
  const shapeS = "Le tracé est converti en forme propre à la validation.";
  const detectArcsS = "Détection des arcs";

  // data

  const dispatch = useDispatch();
  const shape = useSelector((s) => s.mapEditor.freehandShape);
  const detectArcs = useSelector((s) => s.mapEditor.freehandDetectArcs);

  // helpers

  const canDetectArcs = shape === "POLYLINE";

  // handlers

  function handleShapeChange(e, newShape) {
    // a click on the active button turns it off (null)
    dispatch(setFreehandShape(newShape));
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Typography
        variant="caption"
        sx={{
          fontWeight: 700,
          fontSize: "0.7rem",
          textTransform: "uppercase",
          color: "text.secondary",
          letterSpacing: 0.5,
          mb: 0.5,
          display: "block",
        }}
      >
        {titleS}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
        <ToggleButtonGroup
          value={shape}
          exclusive
          size="small"
          onChange={handleShapeChange}
          sx={{ flexGrow: 1 }}
        >
          {FREEHAND_SHAPES.map((key) => {
            const isActive = key === shape;
            return (
              <Tooltip key={key} title={isActive ? "" : SHAPES[key].label}>
                <ToggleButton
                  value={key}
                  aria-label={SHAPES[key].label}
                  sx={{
                    py: 0.25,
                    px: 0.75,
                    gap: 0.5,
                    fontSize: "0.7rem",
                    textTransform: "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  <SvgIcon fontSize="small" viewBox="0 0 24 24">
                    <path
                      d={SHAPES[key].path}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </SvgIcon>
                  {isActive && SHAPES[key].label}
                </ToggleButton>
              </Tooltip>
            );
          })}
        </ToggleButtonGroup>
        <ShortcutBadge>F</ShortcutBadge>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
        <Typography
          variant="body2"
          sx={{
            flex: 1,
            color: canDetectArcs ? "text.primary" : "text.disabled",
          }}
        >
          {detectArcsS}
        </Typography>
        <Switch
          size="small"
          disabled={!canDetectArcs}
          checked={Boolean(detectArcs)}
          onChange={(e) => dispatch(setFreehandDetectArcs(e.target.checked))}
        />
      </Box>
      <Typography
        variant="caption"
        sx={{ display: "block", color: "text.secondary" }}
      >
        {shape ? shapeS : noShapeS}
      </Typography>
    </WhiteSectionGeneric>
  );
}
