import { useEffect, useState } from "react";

import {
  Box,
  IconButton,
  InputBase,
  Slider,
  Tooltip,
  Typography,
} from "@mui/material";
import { Refresh } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

function clampPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

// One-line "Opacité" white section: slider + typed value (%).
// `value` is 0..1. `onChange(value)` fires on commit only (slider released,
// Enter / blur in the field) so a DB-backed caller does not write — and the
// 3D scene does not rebuild — on every tick. `onReset` (optional) shows a
// reset button, e.g. to drop a per-annotation override.
export default function FieldOpacityInline({
  value,
  onChange,
  onReset,
  resetTitle,
  label = "Opacité",
}) {
  // data

  const pct = clampPct((Number.isFinite(value) ? value : 1) * 100) ?? 100;

  // state — local values while sliding / typing, resynced on commit

  const [localPct, setLocalPct] = useState(pct);
  const [text, setText] = useState(String(pct));
  useEffect(() => {
    setLocalPct(pct);
    setText(String(pct));
  }, [pct]);

  // handlers

  function commit(nextPct) {
    if (nextPct === null) {
      setText(String(pct));
      return;
    }
    setLocalPct(nextPct);
    setText(String(nextPct));
    if (nextPct !== pct) onChange?.(nextPct / 100);
  }

  function handleSliderChange(_e, v) {
    setLocalPct(v);
    setText(String(v));
  }

  function handleKeyDown(e) {
    // keep the editor hotkeys out of the field
    e.stopPropagation();
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") {
      setText(String(pct));
      e.currentTarget.blur();
    }
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {label}
        </Typography>
        <Slider
          size="small"
          sx={{ flex: 1, minWidth: 0, mx: 1 }}
          value={localPct}
          min={0}
          max={100}
          step={1}
          onChange={handleSliderChange}
          onChangeCommitted={(_e, v) => commit(clampPct(v))}
        />
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            bgcolor: "background.default",
            borderRadius: 1,
            px: 1,
            py: 0.25,
          }}
        >
          <InputBase
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => commit(clampPct(text))}
            onKeyDown={handleKeyDown}
            onFocus={(e) => e.target.select()}
            inputProps={{ inputMode: "numeric", "aria-label": label }}
            sx={{
              width: 32,
              fontSize: (theme) => theme.typography.body2.fontSize,
              "& input": { textAlign: "right", p: 0 },
            }}
          />
          <Typography variant="body2" color="text.secondary" sx={{ ml: 0.5 }}>
            %
          </Typography>
        </Box>
        {onReset && (
          <Tooltip title={resetTitle ?? ""}>
            <IconButton size="small" onClick={() => onReset()}>
              <Refresh fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>
    </WhiteSectionGeneric>
  );
}
