import { useDispatch, useSelector } from "react-redux";

import { setTouchFreehandEnabled } from "../mapEditorSlice";

import useExitDrawingMode from "../hooks/useExitDrawingMode";

import { Button, IconButton, Paper } from "@mui/material";
import { Check, Close, Gesture, Undo } from "@mui/icons-material";

import { isTouchFreehandMode } from "../constants/touchFreehandModes";

// The 2D editor drives a drawing with the keyboard (InteractionLayer keydown
// listener): Enter commits, Ctrl+Z removes the last point. A touch screen has
// no keyboard — the bar replays those keys.
function pressKey(key, options = {}) {
  const init = { key, bubbles: true, cancelable: true, ...options };
  document.body.dispatchEvent(new KeyboardEvent("keydown", init));
  document.body.dispatchEvent(new KeyboardEvent("keyup", init));
}

// On-screen controls of a drawing in progress, for touch screens: leave the
// tool, « Main levée » (trace with the finger instead of placing the points
// one by one — point-by-point tools only), remove the last point, validate.
// Shown while a drawing tool is on.
export default function ToolbarDrawingTouch({ vertical = false, sx }) {
  const dispatch = useDispatch();

  // strings

  const freehandS = "Main levée";

  const exitS = "Quitter le dessin";
  const undoS = "Retirer le dernier point";
  const validateS = "Valider";

  // data

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const hasFirstPoint = useSelector((s) => s.mapEditor.drawingHasFirstPoint);
  const freehandEnabled = useSelector((s) => s.mapEditor.touchFreehandEnabled);
  const exitDrawingMode = useExitDrawingMode();

  // render

  if (!enabledDrawingMode) return null;

  return (
    <Paper
      elevation={4}
      data-capture-hide
      sx={{
        display: "flex",
        flexDirection: vertical ? "column" : "row",
        alignItems: "center",
        gap: 0.5,
        p: 0.5,
        borderRadius: 999,
        bgcolor: "grey.900",
        color: "common.white",
        pointerEvents: "auto",
        ...sx,
      }}
    >
      <IconButton
        onClick={() => exitDrawingMode()}
        aria-label={exitS}
        sx={{ width: 44, height: 44, color: "inherit" }}
      >
        <Close />
      </IconButton>
      {isTouchFreehandMode(enabledDrawingMode) && (
        <IconButton
          onClick={() => dispatch(setTouchFreehandEnabled(!freehandEnabled))}
          aria-label={freehandS}
          aria-pressed={freehandEnabled}
          sx={{
            width: 44,
            height: 44,
            color: "inherit",
            ...(freehandEnabled && {
              bgcolor: "secondary.main",
              "&:hover": { bgcolor: "secondary.main" },
            }),
          }}
        >
          <Gesture />
        </IconButton>
      )}
      <IconButton
        onClick={() => pressKey("z", { ctrlKey: true })}
        disabled={!hasFirstPoint}
        aria-label={undoS}
        sx={{
          width: 44,
          height: 44,
          color: "inherit",
          "&.Mui-disabled": { color: "grey.600" },
        }}
      >
        <Undo />
      </IconButton>
      {vertical ? (
        <IconButton
          onClick={() => pressKey("Enter")}
          disabled={!hasFirstPoint}
          aria-label={validateS}
          sx={{
            width: 44,
            height: 44,
            bgcolor: "common.white",
            color: "grey.900",
            "&:hover": { bgcolor: "grey.200" },
            "&.Mui-disabled": { bgcolor: "grey.700", color: "grey.500" },
          }}
        >
          <Check />
        </IconButton>
      ) : (
        <Button
          onClick={() => pressKey("Enter")}
          disabled={!hasFirstPoint}
          startIcon={<Check />}
          sx={{
            height: 44,
            px: 2,
            borderRadius: 999,
            fontWeight: 700,
            bgcolor: "common.white",
            color: "grey.900",
            "&:hover": { bgcolor: "grey.200" },
            "&.Mui-disabled": { bgcolor: "grey.700", color: "grey.500" },
          }}
        >
          {validateS}
        </Button>
      )}
    </Paper>
  );
}
