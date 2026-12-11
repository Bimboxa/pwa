import { useDispatch } from "react-redux";

import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";

import { Architecture as Scale } from "@mui/icons-material";
import { Box, IconButton, Paper, Tooltip } from "@mui/material";

import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import useCommandsRuntime from "Features/commandsToolbar/hooks/useCommandsRuntime";
import { COMMANDS_BY_KEY } from "Features/commandsToolbar/commands";

// Bottom-left « Cote » button of the 3D editor: quick access to the
// « Dessiner — Cote » command (DRAW_COTE, template-less two-click cote). The
// two points ride the generic 3D drawing pipeline, so they get the snaps,
// axis locks and typed lengths of a polyline draw. Same availability as the
// toolbar command (read from the mounted toolbar's runtime); a click on the
// armed button leaves the tool; hotkey « Q » (declared on the command) arms it — the letter is
// shown in a badge hung on the bottom-right corner (same badge as « Z » / « T »). Same compass icon as the 2D editor's scale /
// cote button (ButtonEditScaleVariantFirst).
export default function ButtonQuickCoteThreed() {
  const dispatch = useDispatch();

  // strings

  const tooltipS = "Cote";

  // data

  const runtime = useCommandsRuntime();
  const command = COMMANDS_BY_KEY.DRAW_COTE;

  // helpers

  if (!runtime || !command) return null;
  const state = command.getState(runtime.ctx) ?? {};
  const enabled = Boolean(state.enabled);
  const active = Boolean(state.active);
  const title = !enabled && state.reason ? state.reason : tooltipS;
  const hotkeyLabel = command.hotkey?.key?.toUpperCase();

  // handlers

  function handleClick() {
    if (active) {
      dispatch(setEnabledDrawingMode(null));
      dispatch(setNewAnnotation({}));
      return;
    }
    command.run(runtime.ctx, runtime.deps);
  }

  // render

  return (
    <Tooltip title={title} placement="right">
      <Paper
        elevation={2}
        sx={{
          borderRadius: "8px",
          display: "inline-flex",
          width: 40,
          height: 40,
          p: 0.5,
          boxSizing: "border-box",
          position: "relative",
        }}
      >
        {hotkeyLabel && (
          <Box
            sx={{
              position: "absolute",
              bottom: -6,
              right: -2,
              transform: "scale(0.75)",
              transformOrigin: "bottom right",
              pointerEvents: "none",
              zIndex: 1,
              bgcolor: "background.paper",
              borderRadius: "6px",
              lineHeight: 0,
            }}
          >
            <ShortcutBadge>{hotkeyLabel}</ShortcutBadge>
          </Box>
        )}
        <IconButton
          onClick={handleClick}
          disabled={!enabled}
          color={active ? "primary" : "default"}
          aria-label={tooltipS}
          aria-pressed={active}
          sx={{
            width: 32,
            height: 32,
            bgcolor: active ? "action.selected" : undefined,
          }}
        >
          <Scale />
        </IconButton>
      </Paper>
    </Tooltip>
  );
}
