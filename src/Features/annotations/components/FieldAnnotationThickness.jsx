import React, { useState, useEffect, useRef } from "react";
import { Typography, InputBase, Box, Menu, MenuItem } from "@mui/material";

import usePendingFieldCommit from "../hooks/usePendingFieldCommit";
import parseNumericFieldInput, {
  isNumericFieldFormula,
} from "../utils/parseNumericFieldInput";

import FieldShortcutBadge from "./FieldShortcutBadge";

const FIELD = "strokeWidth";
const UNIT_FIELD = "strokeWidthUnit";
const UNIT_OPTIONS = ["PX", "CM"];

export default function FieldAnnotationThickness({
  annotation,
  onChange,
  disabled = false,
  active = false,
  shortcut,
  // Edit toolbars of a stored annotation: the typed value is committed once,
  // when the field is left (blur / Enter), instead of while typing. Escape
  // restores the stored value.
  commitOnBlur = false,
}) {
  const [localValue, setLocalValue] = useState(annotation?.[FIELD] ?? "");
  const [unitAnchorEl, setUnitAnchorEl] = useState(null);

  const debounceTimer = useRef(null);

  // A stroke width is never null: an emptied field falls back to the stored
  // value instead of committing.
  const pendingCommit = usePendingFieldCommit({
    field: FIELD,
    targetId: annotation?.id,
    allowNull: false,
  });

  useEffect(() => {
    setLocalValue(annotation?.[FIELD] ?? "");
  }, [annotation?.[FIELD], annotation?.id]);

  const commonFontStyles = {
    fontSize: (theme) => theme.typography.body2?.fontSize,
    fontFamily: (theme) => theme.typography.body2?.fontFamily,
    fontWeight: (theme) => theme.typography.body2?.fontWeight,
    lineHeight: (theme) => theme.typography.body2?.lineHeight || 1.5,
    letterSpacing: "normal",
  };

  const unit = annotation?.[UNIT_FIELD] ?? "PX";
  const unitLabel = unit.toLowerCase();

  const processValue = (inputValue) => {
    let valStr = String(inputValue).replace(",", ".");
    if (valStr.endsWith(".")) return valStr;
    const numberVal = parseFloat(valStr);
    return !isNaN(numberVal) ? numberVal : valStr;
  };

  function handleChange(e) {
    if (!annotation || disabled) return;
    e.stopPropagation();
    e.preventDefault();

    const newValue = e.target.value;
    setLocalValue(newValue);

    if (commitOnBlur) {
      pendingCommit.setPending({
        target: annotation,
        value: newValue,
        onChange,
      });
      return;
    }

    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    // A formula ("=0.2+0.05") is computed when the field is left.
    if (isNumericFieldFormula(newValue)) return;

    debounceTimer.current = setTimeout(() => {
      const finalValue = processValue(newValue);
      onChange({ ...annotation, [FIELD]: finalValue });
    }, 400);
  }

  function handleBlur() {
    if (!commitOnBlur) {
      if (!annotation || disabled || !isNumericFieldFormula(localValue)) return;
      const computed = parseNumericFieldInput(localValue);
      if (Number.isFinite(computed)) {
        setLocalValue(computed);
        onChange({ ...annotation, [FIELD]: computed });
      } else {
        setLocalValue(annotation?.[FIELD] ?? "");
      }
      return;
    }
    // Nothing written (unchanged, invalid or discarded input): echo the
    // stored value back.
    if (!pendingCommit.flush()) setLocalValue(annotation?.[FIELD] ?? "");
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

  function handleOpenUnit(e) {
    if (disabled) return;
    setUnitAnchorEl(e.currentTarget);
  }

  function handleSelectUnit(nextUnit) {
    setUnitAnchorEl(null);
    if (!annotation || nextUnit === unit) return;
    onChange({ ...annotation, [UNIT_FIELD]: nextUnit });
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
        Ep.
      </Typography>

      {shortcut && <FieldShortcutBadge active={active}>{shortcut}</FieldShortcutBadge>}

      <Box sx={{ display: "grid", alignItems: "center", position: "relative" }}>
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
        onClick={handleOpenUnit}
        sx={{
          cursor: disabled ? "default" : "pointer",
          px: 0.5,
          borderRadius: 0.5,
          ...(!disabled && { "&:hover": { bgcolor: "action.hover" } }),
        }}
      >
        {unitLabel}
      </Typography>

      <Menu
        anchorEl={unitAnchorEl}
        open={Boolean(unitAnchorEl)}
        onClose={() => setUnitAnchorEl(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        transformOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        {UNIT_OPTIONS.map((opt) => (
          <MenuItem
            key={opt}
            selected={opt === unit}
            onClick={() => handleSelectUnit(opt)}
            dense
          >
            {opt.toLowerCase()}
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
