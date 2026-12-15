import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  clearStepsBuffer,
  setStepsBuffer,
} from "Features/mapEditor/mapEditorSlice";

import { InputBase, Paper, Typography } from "@mui/material";

import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import PATTERN_REPEAT_DRAWING_MODES from "Features/mapEditor/constants/patternRepeatDrawingModes";

// ---------------------------------------------------------------------------
// SectionDrawingSteps — « Marches » row of the drawing helper
// (SectionDrawingHelperContent), click-drawn paths only (2D and 3D): with a
// count typed, the next click places that many steps between the last point
// and the clicked one (utils/drawingSteps.js), then the count is dropped.
//
// M (2D InteractionLayer / 3D useDrawingPointerHandlers) focuses the field
// through mapEditor.stepsFocusRequestId; the click that consumes the count
// (mapEditor.stepsResetId) blurs it, so the drawing keys work again. Enter
// leaves the field with its count, Escape drops the count.
// ---------------------------------------------------------------------------

export default function SectionDrawingSteps() {
  const dispatch = useDispatch();
  const inputRef = useRef(null);

  // strings

  const labelS = "Marches";
  const placeholderS = "—";

  // data

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const stepsBuffer = useSelector((s) => s.mapEditor.stepsBuffer);
  const focusRequestId = useSelector((s) => s.mapEditor.stepsFocusRequestId);
  const resetId = useSelector((s) => s.mapEditor.stepsResetId);

  // helpers

  const pending = stepsBuffer.length > 0;

  // effects

  // The first run is the mount, not a request: skipped.
  const focusRequestIdRef = useRef(focusRequestId);
  useEffect(() => {
    if (focusRequestIdRef.current === focusRequestId) return;
    focusRequestIdRef.current = focusRequestId;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusRequestId]);

  const resetIdRef = useRef(resetId);
  useEffect(() => {
    if (resetIdRef.current === resetId) return;
    resetIdRef.current = resetId;
    inputRef.current?.blur();
  }, [resetId]);

  // handlers

  function handleChange(e) {
    dispatch(setStepsBuffer(e.target.value));
  }

  function handleKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      inputRef.current?.blur();
    } else if (e.key === "Escape") {
      // Drops the count only, not the drawing in progress.
      e.preventDefault();
      e.stopPropagation();
      dispatch(clearStepsBuffer());
    }
  }

  // render

  if (!PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingMode)) return null;

  return (
    <Paper
      variant="outlined"
      sx={{
        px: 1,
        py: 0.5,
        borderRadius: 1,
        bgcolor: "background.paper",
        display: "flex",
        alignItems: "center",
        gap: 1,
      }}
    >
      <Typography
        variant="body2"
        sx={{ flex: 1, fontSize: "0.85rem", color: "text.primary" }}
      >
        {labelS}
      </Typography>
      <InputBase
        inputRef={inputRef}
        value={stepsBuffer}
        placeholder={placeholderS}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        inputProps={{
          inputMode: "numeric",
          "aria-label": labelS,
          sx: { textAlign: "right", p: 0 },
        }}
        sx={{
          width: 64,
          px: 0.75,
          py: 0.25,
          fontSize: "0.8rem",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          borderRadius: 1,
          border: "1px solid",
          borderColor: pending ? "primary.main" : "divider",
          bgcolor: pending ? "action.hover" : "transparent",
          "&.Mui-focused": { borderColor: "primary.main" },
        }}
      />
      <ShortcutBadge>M</ShortcutBadge>
    </Paper>
  );
}
