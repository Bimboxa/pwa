import { useEffect, useRef, useState } from "react";

import { Box, InputBase, Tooltip } from "@mui/material";

import useAnnotationLabelEdit from "../hooks/useAnnotationLabelEdit";

// Compact, auto-sized name field of an annotation for the edit toolbar
// header (same look as FieldAnnotationHeight). The typed text is committed
// once, when the field is left (blur / Enter); Escape restores the stored
// value. Which record the name lives on: see useAnnotationLabelEdit.
export default function FieldAnnotationLabelDense({ annotation }) {
  // strings

  const placeholderS = "Nom";

  // data

  const { fieldLabel, value, commit } = useAnnotationLabelEdit(annotation);

  // state

  const [localValue, setLocalValue] = useState(value);
  // Pending entry { text, commit }: captures the commit handler at typing
  // time, so a late commit (selection moved on, toolbar closed) still lands
  // on the annotation the user was editing.
  const pendingRef = useRef(null);

  // helpers

  function flush() {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    pending.commit(pending.text);
  }

  const fontStyles = {
    fontSize: (theme) => theme.typography.body2?.fontSize,
    fontFamily: (theme) => theme.typography.body2?.fontFamily,
    fontWeight: (theme) => theme.typography.body2?.fontWeight,
    lineHeight: (theme) => theme.typography.body2?.lineHeight || 1.5,
    letterSpacing: "normal",
  };

  // effects

  useEffect(() => {
    setLocalValue(value);
  }, [value, annotation?.id]);

  // Safety net: a focused input removed from the DOM gets no reliable blur
  // (toolbar closed by a deselection), and the selection can change while
  // the toolbar stays mounted.
  useEffect(() => {
    return () => flush();
  }, [annotation?.id]);

  // handlers

  function handleChange(e) {
    const text = e.target.value;
    setLocalValue(text);
    pendingRef.current = { text, commit };
  }

  function handleBlur() {
    flush();
  }

  function handleKeyDown(e) {
    // Keep the typed keys away from the editor hotkeys (Delete, tools…).
    e.stopPropagation();
    if (e.key === "Enter") {
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      pendingRef.current = null;
      setLocalValue(value);
      e.currentTarget.blur();
    }
  }

  // render

  return (
    <Tooltip title={fieldLabel}>
      <Box
        onMouseDown={(e) => e.stopPropagation()}
        sx={{
          display: "grid",
          alignItems: "center",
          position: "relative",
          minWidth: 0,
          maxWidth: 160,
          flexShrink: 1,
        }}
      >
        {/* Ghost: drives the width from the typed text */}
        <Box
          component="span"
          sx={{
            gridArea: "1 / 1 / 2 / 2",
            visibility: "hidden",
            whiteSpace: "pre",
            overflow: "hidden",
            minWidth: "48px",
            boxSizing: "border-box",
            px: 1,
            ...fontStyles,
          }}
        >
          {localValue || placeholderS}
        </Box>

        <InputBase
          value={localValue}
          placeholder={placeholderS}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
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
              ...fontStyles,
              bgcolor: "background.default",
              px: 1,
              boxSizing: "border-box",
              height: "100%",
              paddingTop: 0,
              paddingBottom: 0,
              borderRadius: 0.5,
              textOverflow: "ellipsis",
            },
          }}
        />
      </Box>
    </Tooltip>
  );
}
