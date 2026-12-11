import {
  Box,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import KeyChip from "Features/annotations/components/KeyChip";

import { NORMAL_AXES, NORMAL_AXIS_LABELS } from "../constants/normalAxes";

// ---------------------------------------------------------------------------
// RowNormalAxisToggle — « Axe normal » row of the drawing helper: the N key
// cap, the label and the Auto / Z / X / Y toggle. Shared by the blank page
// placement (SectionBlankBaseMapPlacementHelper) and the 3D rectangle
// (SectionRectangleNormalAxis); the N key itself is handled by each tool.
//
// titles: { AUTO, X, Y, Z } tooltips of the options.
// onChange(axis): never called with an empty value.
// ---------------------------------------------------------------------------

export default function RowNormalAxisToggle({ value, onChange, titles = {} }) {
  // strings

  const normalS = "Axe normal";

  // handlers

  // The 3D key handlers ignore a focused control's keys: the toggle gives
  // the keyboard back to the 3D view.
  function handleChange(e, axis) {
    if (axis === null || axis === undefined) return;
    onChange?.(axis);
    e.currentTarget?.blur?.();
  }

  // render

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minHeight: 36 }}>
      <KeyChip>N</KeyChip>
      <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
        {normalS}
      </Typography>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={value}
        onChange={handleChange}
      >
        {NORMAL_AXES.map((axis) => (
          <ToggleButton
            key={axis}
            value={axis}
            title={titles[axis]}
            aria-label={titles[axis]}
            sx={{ textTransform: "none", px: 1, py: 0.25 }}
          >
            {NORMAL_AXIS_LABELS[axis]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}
