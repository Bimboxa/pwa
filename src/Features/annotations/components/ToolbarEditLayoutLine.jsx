import { useEffect, useState } from "react";

import { useDispatch } from "react-redux";

import { setSubSelection } from "Features/selection/selectionSlice";

import { Box, IconButton, InputBase, Tooltip, Typography } from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutline";

import useSelectedLayoutLineData from "Features/annotations/hooks/useSelectedLayoutLineData";
import useDeleteLayoutLine from "Features/annotations/hooks/useDeleteLayoutLine";
import useUpdateLayoutLine from "Features/annotations/hooks/useUpdateLayoutLine";

import FieldAnnotationHeight from "./FieldAnnotationHeight";

// Inline row for the currently sub-selected layoutLine ("Ligne de
// calepinage"): editable label and spacing (or bars / m, following the
// line's density mode), bar count, total linear, delete. Alignment / color /
// render mode stay in the properties panel.
export default function ToolbarEditLayoutLine({ accentColor }) {
  const dispatch = useDispatch();

  // data

  const { annotation, index, layoutLine, hasLayoutLine, layout } =
    useSelectedLayoutLineData();
  const deleteLayoutLine = useDeleteLayoutLine();
  const updateLayoutLine = useUpdateLayoutLine();

  // state

  const storedLabel = layoutLine?.label ?? "";
  const [label, setLabel] = useState(storedLabel);

  // keep the field in sync when the stored value changes (other line, undo)
  useEffect(() => {
    setLabel(storedLabel);
  }, [storedLabel, annotation?.id, index]);

  // helpers

  const isPerMeter = layoutLine?.densityMode === "PER_METER";
  // Stable synthetic id so the field re-syncs when another line is selected.
  const lineId = `${annotation?.id}::LAYOUT_LINE::${index}`;
  const densityValue = Number(layoutLine?.densityValue);

  // handlers

  function commitLabel() {
    if (label === storedLabel) return;
    updateLayoutLine(index, { label });
  }

  function handleLabelKeyDown(e) {
    // Keep Backspace / Delete inside the field (no annotation deletion).
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setLabel(storedLabel);
      e.currentTarget.blur();
    }
  }

  function handleDensityChange(o) {
    const v = Number(o?.densityValue);
    if (!Number.isFinite(v) || v <= 0) return;
    updateLayoutLine(index, { densityValue: v });
  }

  async function handleDelete() {
    await deleteLayoutLine({ annotationId: annotation?.id, index });
    dispatch(setSubSelection({ partId: null, partType: null }));
  }

  // render

  if (!annotation || !hasLayoutLine) return null;

  const caption = `${layout?.barCount ?? 0} barres · ${(layout?.totalLengthM ?? 0).toFixed(2)} ml`;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        px: 1.25,
        py: 0.25,
        gap: 0.5,
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Typography variant="body2" color="text.secondary" noWrap>
        Calep. {index + 1}
      </Typography>
      <InputBase
        value={label}
        placeholder="Libellé"
        onChange={(e) => setLabel(e.target.value)}
        onBlur={commitLabel}
        onKeyDown={handleLabelKeyDown}
        sx={{
          flex: 1,
          minWidth: 80,
          "& .MuiInputBase-input": {
            fontSize: (theme) => theme.typography.body2?.fontSize,
            bgcolor: "background.default",
            px: 1,
            py: 0.25,
            borderRadius: 0.5,
          },
        }}
      />
      <FieldAnnotationHeight
        annotation={{
          id: lineId,
          densityValue: Number.isFinite(densityValue) ? densityValue : null,
        }}
        field="densityValue"
        label={isPerMeter ? "Barres" : "Esp."}
        unit={isPerMeter ? "/m" : "cm"}
        onChange={handleDensityChange}
      />
      <Tooltip title={caption}>
        <Typography
          variant="caption"
          noWrap
          sx={{ color: "text.secondary", flexShrink: 0 }}
        >
          {(layout?.totalLengthM ?? 0).toFixed(2)} ml
        </Typography>
      </Tooltip>
      <Tooltip title="Supprimer la ligne de calepinage">
        <IconButton
          size="small"
          onClick={handleDelete}
          sx={{
            color: "text.disabled",
            "&:hover": {
              color: accentColor || "text.primary",
              bgcolor: (accentColor || "#000") + "18",
            },
          }}
        >
          <DeleteOutline fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
