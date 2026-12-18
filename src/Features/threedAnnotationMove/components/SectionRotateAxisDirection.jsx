import { useDispatch, useSelector } from "react-redux";

import {
  Box,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";

import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import {
  ROTATE_AXIS_DIRECTION_HINT,
  ROTATE_AXIS_DIRECTION_LABELS,
  ROTATE_AXIS_DIRECTION_TITLE,
} from "Features/annotationTransform/constants/transformToolStrings";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import setRotateAxisDirectionService from "../services/setRotateAxisDirectionService";
import { ROTATE_AXIS_NORMAL, ROTATE_AXIS_Z } from "../utils/rotateAxisFrame";

// ---------------------------------------------------------------------------
// SectionRotateAxisDirection — « Direction de l'axe » card of the 3D
// « Tourner » helper: the rotation axis is the vertical (« Axe Z », default)
// or the normal of the annotation's base map. The « D » key toggles it from
// anywhere (useRotateAnnotationPointerHandlers); the buttons write the same
// state through setRotateAxisDirectionService.
// ---------------------------------------------------------------------------

const DIRECTIONS = [ROTATE_AXIS_Z, ROTATE_AXIS_NORMAL];

export default function SectionRotateAxisDirection() {
  const dispatch = useDispatch();

  // data

  const axisDirection = useSelector(
    (s) => s.threedEditor.rotateAnnotationMode.axisDirection
  );
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);

  // handlers

  function handleChange(e, next) {
    // The tool's keys skip nothing on a button, but keep the focus out of
    // the card so Enter validates the rotation, not the button.
    e.currentTarget.blur();
    if (!next || next === axisDirection) return;
    setRotateAxisDirectionService({
      editor: getActiveThreedEditor(),
      axisDirection: next,
      yawDeg,
      dispatch,
    });
  }

  // render

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 1,
        borderRadius: 2,
        bgcolor: "background.paper",
        display: "flex",
        flexDirection: "column",
        gap: 1,
      }}
    >
      <Box
        sx={{
          px: 0.5,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {ROTATE_AXIS_DIRECTION_TITLE}
        </Typography>
        <ShortcutBadge>D</ShortcutBadge>
      </Box>
      <Tooltip title={ROTATE_AXIS_DIRECTION_HINT} placement="left">
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          color="primary"
          value={axisDirection}
          onChange={handleChange}
        >
          {DIRECTIONS.map((direction) => (
            <ToggleButton
              key={direction}
              value={direction}
              sx={{ textTransform: "none", py: 0.25 }}
            >
              {ROTATE_AXIS_DIRECTION_LABELS[direction]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Tooltip>
    </Paper>
  );
}
