import { ToggleButton, ToggleButtonGroup } from "@mui/material";

import {
  LEVEL_PLANE_KINDS,
  getLevelPlaneKind,
} from "../utils/levelPlanePredicates";

// Kind of a level plane: « Surface » (the walls stand on it) or « Sous-face »
// (the walls stop under it).
export default function FieldLevelPlaneKind({
  plane,
  onChange,
  disabled = false,
}) {
  // helpers

  const kind = getLevelPlaneKind(plane);

  // render

  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={kind}
      disabled={disabled}
      onChange={(e, next) => next && onChange?.(next)}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {LEVEL_PLANE_KINDS.map(({ key, label }) => (
        <ToggleButton
          key={key}
          value={key}
          sx={{
            py: 0.125,
            px: 1,
            textTransform: "none",
            fontSize: (theme) => theme.typography.caption.fontSize,
            "&.Mui-selected, &.Mui-selected:hover": {
              color: "common.white",
              bgcolor: "secondary.main",
            },
          }}
        >
          {label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
