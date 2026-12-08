import React, { useState, useEffect, useRef } from "react";
import { Typography, InputBase, Box } from "@mui/material";

import usePendingFieldCommit from "../hooks/usePendingFieldCommit";
import parseNumericFieldInput, {
  isNumericFieldFormula,
} from "../utils/parseNumericFieldInput";

import FieldShortcutBadge from "./FieldShortcutBadge";

export default function FieldAnnotationHeight({
  annotation,
  onChange,
  label: labelProp,
  field: fieldProp,
  unit: unitProp,
  disabled = false,
  active = false,
  shortcut,
  // Display-only rounding of the incoming value: what the user TYPES is
  // committed untouched, only the echo of the stored value is shortened.
  // Millimeter by default — a stored value carrying float noise
  // (-1.0000000128…) must not flood the toolbar.
  displayDecimals = 3,
  // Edit toolbars of a stored annotation: the typed value is committed once,
  // when the field is left (blur / Enter), instead of while typing. Escape
  // restores the stored value.
  commitOnBlur = false,
}) {
  const field = fieldProp ?? "height";
  // For POLYGON shapes, "height" is semantically a thickness ("épaisseur")
  const isPolygon =
    annotation?.type === "POLYGON" || annotation?.drawingShape === "POLYGON";
  const label = labelProp ?? (isPolygon ? "ep." : "ht.");
  const unit = unitProp ?? "m";

  // Number() strips the trailing zeros toFixed leaves behind (2.500 → 2.5).
  const toDisplay = (value) =>
    displayDecimals != null &&
    typeof value === "number" &&
    Number.isFinite(value)
      ? Number(value.toFixed(displayDecimals))
      : (value ?? "");

  // 1. We need local state to manage the input value immediately while typing
  const [localValue, setLocalValue] = useState(toDisplay(annotation?.[field]));

  // 2. We use a ref to store the timer ID so it persists across renders
  const debounceTimer = useRef(null);

  const pendingCommit = usePendingFieldCommit({
    field,
    targetId: annotation?.id,
  });

  // 3. Sync local state if the prop changes externally (e.g. selecting a different node)
  useEffect(() => {
    setLocalValue(toDisplay(annotation?.[field]));
  }, [annotation?.[field], annotation?.id]);

  const commonFontStyles = {
    fontSize: (theme) => theme.typography.body2?.fontSize,
    fontFamily: (theme) => theme.typography.body2?.fontFamily,
    fontWeight: (theme) => theme.typography.body2?.fontWeight,
    lineHeight: (theme) => theme.typography.body2?.lineHeight || 1.5,
    letterSpacing: "normal",
  };

  /**
   * Logic to determine if we send a Number or a String
   */
  const processValue = (inputValue) => {
    // Normalize string
    let valStr = String(inputValue).replace(",", ".");

    // Rule: If it ends with a dot (e.g. "2."), keep as string
    if (valStr.endsWith(".")) {
      return valStr;
    }

    // Attempt conversion
    const numberVal = parseFloat(valStr);

    // Rule: If it is a valid number, return Number type.
    // Otherwise (empty string, text, etc.), return the sanitized string.
    return !isNaN(numberVal) ? numberVal : valStr;
  };

  async function handleChange(e) {
    if (!annotation || disabled) return;
    e.stopPropagation();
    e.preventDefault();

    const newValue = e.target.value;

    // 1. Update UI immediately
    setLocalValue(newValue);

    if (commitOnBlur) {
      pendingCommit.setPending({
        target: annotation,
        value: newValue,
        onChange,
      });
      return;
    }

    // 2. Clear previous timer
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    // 3. Set new timer (Debounce 400ms)
    debounceTimer.current = setTimeout(() => {
      const finalValue = processValue(newValue);

      // Transient typing states ("2.", "abc") must stay local: persisting a
      // string breaks consumers that call height.toFixed(). Only commit a
      // number, or null when the field was cleared.
      if (typeof finalValue === "string") {
        if (finalValue === "") onChange({ ...annotation, [field]: null });
        return;
      }
      onChange({ ...annotation, [field]: finalValue });
    }, 400);
  }

  function handleBlur() {
    if (!commitOnBlur) {
      // A formula ("=-0.73-3.6") never commits while typing: compute it when
      // the field is left.
      if (!annotation || disabled || !isNumericFieldFormula(localValue)) return;
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      const computed = parseNumericFieldInput(localValue);
      if (Number.isFinite(computed)) {
        setLocalValue(toDisplay(computed));
        onChange({ ...annotation, [field]: computed });
      } else {
        setLocalValue(toDisplay(annotation?.[field]));
      }
      return;
    }
    // Nothing written (unchanged, invalid or discarded input): echo the
    // stored value back.
    if (!pendingCommit.flush()) setLocalValue(toDisplay(annotation?.[field]));
  }

  function handleKeyDown(e) {
    if (e.key === "Backspace" || e.key === "Delete") {
      e.stopPropagation();
    }
    if (!commitOnBlur) {
      if (e.key === "Enter" && isNumericFieldFormula(localValue))
        e.currentTarget.blur();
      return;
    }
    if (e.key === "Enter") {
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      pendingCommit.discard();
      e.currentTarget.blur();
    }
  }

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        p: 0.5,
        // Inline in the drawing toolbar: never squeeze the label / unit.
        flexShrink: 0,
        ...(disabled && { pointerEvents: "none" }),
      }}
    >
      <Typography
        variant="body2"
        color={
          disabled
            ? "text.disabled"
            : active
              ? "primary.main"
              : "text.secondary"
        }
        noWrap
      >
        {label}
      </Typography>

      {shortcut && <FieldShortcutBadge active={active}>{shortcut}</FieldShortcutBadge>}

      <Box sx={{ display: "grid", alignItems: "center", position: "relative" }}>
        {/* 1. Le FANTÔME (Maître des dimensions) - Uses localValue now */}
        <Box
          component="span"
          sx={{
            gridArea: "1 / 1 / 2 / 2",
            visibility: "hidden",
            whiteSpace: "pre",
            minWidth: "30px",
            boxSizing: "border-box",
            px: 1,
            ...commonFontStyles,
          }}
        >
          {localValue || " "}
        </Box>

        {/* 2. L'INPUT (Esclave des dimensions) - Uses localValue now */}
        <InputBase
          value={localValue}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          readOnly={disabled}
          fullWidth
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            gridArea: "1 / 1 / 2 / 2",
            margin: 0,

            "& .MuiInputBase-input": {
              ...commonFontStyles,
              bgcolor: "background.default",
              color: disabled ? "text.disabled" : undefined,
              px: 1,
              boxSizing: "border-box",
              textAlign: "left",
              height: "100%",
              paddingTop: 0,
              paddingBottom: 0,
              borderRadius: 0.5,
              boxShadow: active
                ? (theme) => `inset 0 0 0 1.5px ${theme.palette.primary.main}`
                : "none",
            },
          }}
        />
      </Box>

      <Typography
        variant="body2"
        color={disabled ? "text.disabled" : "text.secondary"}
        noWrap
      >
        {unit}
      </Typography>
    </Box>
  );
}
