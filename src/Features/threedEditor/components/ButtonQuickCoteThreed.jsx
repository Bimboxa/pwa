import { useDispatch } from "react-redux";

import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";

import { IconButton, Paper, Tooltip } from "@mui/material";

import useCommandsRuntime from "Features/commandsToolbar/hooks/useCommandsRuntime";
import { COMMANDS_BY_KEY } from "Features/commandsToolbar/commands";

// Bottom-left « Cote » button of the 3D editor: quick access to the
// « Dessiner — Cote » command (DRAW_COTE, template-less two-click cote). The
// two points ride the generic 3D drawing pipeline, so they get the snaps,
// axis locks and typed lengths of a polyline draw. Same availability as the
// toolbar command (read from the mounted toolbar's runtime); a click on the
// armed button leaves the tool.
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
        }}
      >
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
          {command.icon}
        </IconButton>
      </Paper>
    </Tooltip>
  );
}
