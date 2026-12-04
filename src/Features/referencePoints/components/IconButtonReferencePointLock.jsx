import { IconButton, Tooltip } from "@mui/material";
import {
  LockOpenOutlined as LockOpenIcon,
  LockOutlined as LockIcon,
} from "@mui/icons-material";

import updateReferencePointService from "../services/updateReferencePointService";

// Toggle of `positionLocked` of a reference point.
// - unlocked (default): dragging its mark in a 2D editor moves the POINT;
// - locked: the point is a fixed landmark — dragging its mark moves the BASE
//   MAP instead, and its coordinates are not editable.
export default function IconButtonReferencePointLock({
  point,
  disabled = false,
  iconSize = 18,
  sx,
}) {
  // strings

  const lockedS =
    "Position verrouillée : glisser le repère déplace le fond de plan";
  const unlockedS = "Position libre : glisser le repère le déplace";

  // helpers

  const locked = Boolean(point?.positionLocked);
  const Icon = locked ? LockIcon : LockOpenIcon;

  // handlers

  function handleClick(e) {
    e.stopPropagation();
    updateReferencePointService(point.id, { positionLocked: !locked });
  }

  // render

  if (!point) return null;

  return (
    <Tooltip title={locked ? lockedS : unlockedS}>
      <span>
        <IconButton
          size="small"
          disabled={disabled}
          onClick={handleClick}
          onMouseDown={(e) => e.stopPropagation()}
          sx={{
            flexShrink: 0,
            color: locked ? "secondary.main" : "text.disabled",
            ...sx,
          }}
        >
          <Icon sx={{ fontSize: iconSize }} />
        </IconButton>
      </span>
    </Tooltip>
  );
}
