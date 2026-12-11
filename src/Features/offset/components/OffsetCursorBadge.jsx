import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { Box } from "@mui/material";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";

import {
  getOffsetSession,
  subscribeOffsetSession,
} from "../services/offsetSessionStore";

const OFFSET_X = 18;
const OFFSET_Y = 14;

// Badge next to the cursor of the « Offset » command (2D and 3D editors):
// the live distance (padlock when typed) or the reason of a refusal. Fed by
// offsetSessionStore (`badge`, client px).
export default function OffsetCursorBadge() {
  // data

  const { badge } = useSyncExternalStore(
    subscribeOffsetSession,
    getOffsetSession
  );

  // render

  if (!badge?.text) return null;
  const isError = badge.tone === "error";
  return createPortal(
    <Box
      sx={{
        position: "fixed",
        left: 0,
        top: 0,
        transform: `translate(${badge.x + OFFSET_X}px, ${badge.y + OFFSET_Y}px)`,
        zIndex: (theme) => theme.zIndex.tooltip,
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        px: 0.75,
        py: 0.25,
        borderRadius: 1,
        fontSize: "0.75rem",
        fontWeight: 600,
        whiteSpace: "nowrap",
        color: "common.white",
        bgcolor: isError
          ? "error.main"
          : badge.locked
            ? "primary.main"
            : "rgba(0, 0, 0, 0.8)",
      }}
    >
      {badge.locked && <LockOutlinedIcon sx={{ fontSize: 12 }} />}
      {badge.text}
    </Box>,
    document.body
  );
}
