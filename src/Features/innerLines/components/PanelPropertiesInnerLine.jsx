import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";

import { setSubSelection } from "Features/selection/selectionSlice";

import {
  Box,
  Typography,
  IconButton,
  TextField,
  FormControlLabel,
  Checkbox,
  Button,
} from "@mui/material";
import {
  ArrowBack as Back,
  DeleteOutline as Delete,
} from "@mui/icons-material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";

import useSelectedInnerLineData from "Features/innerLines/hooks/useSelectedInnerLineData";
import setInnerLineIsoHeightService from "Features/innerLines/services/setInnerLineIsoHeightService";
import deleteInnerLinesService from "Features/innerLines/services/deleteInnerLinesService";
import commitPointsOffsetsService from "Features/threedVertexOffset/services/commitPointsOffsetsService";

// Height field (meters, offsetTop semantics), committed on blur / Enter.
function FieldHeight({ label, value, resetKey, onCommit }) {
  const [localValue, setLocalValue] = useState(value ?? 0);

  useEffect(() => {
    setLocalValue(value ?? 0);
  }, [value, resetKey]);

  function commit() {
    const h = parseFloat(String(localValue).replace(",", "."));
    if (!Number.isFinite(h)) {
      setLocalValue(value ?? 0);
      return;
    }
    if (h !== (value ?? 0)) onCommit(h);
  }

  return (
    <TextField
      label={label}
      size="small"
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.target.blur();
        e.stopPropagation();
      }}
      variant="filled"
    />
  );
}

// Properties of the sub-selected inner line of a POLYGON: isoHeight flag,
// heights of its two ends, deletion.
export default function PanelPropertiesInnerLine() {
  const dispatch = useDispatch();

  // strings

  const title = "Ligne intérieure";
  const isoLabel = "Courbe de niveau (isoHeight)";
  const heightLabel = "Hauteur (m)";
  const deleteLabel = "Supprimer la ligne";
  const emptyLabel = "Aucune ligne sélectionnée";

  // data

  const { annotation, line, pointA, pointB } = useSelectedInnerLineData();

  // helpers

  const annotationId = annotation?.id;
  const isIso = Boolean(line?.isoHeight);

  // handlers

  function handleBack() {
    dispatch(setSubSelection({ partId: null, partType: null }));
  }

  function handleIsoChange() {
    setInnerLineIsoHeightService({
      annotationId,
      lineId: line.id,
      isoHeight: !isIso,
    });
  }

  function handleIsoHeightCommit(height) {
    setInnerLineIsoHeightService({ annotationId, lineId: line.id, height });
  }

  function handlePointHeightCommit(pointId, height) {
    commitPointsOffsetsService({
      annotationId,
      offsetsByPointId: { [pointId]: { offsetTop: height } },
    });
  }

  async function handleDelete() {
    await deleteInnerLinesService({ annotationId, lineIds: [line.id] });
    dispatch(setSubSelection({ partId: null, partType: null }));
  }

  // render - no selection

  if (!line || !pointA || !pointB) {
    return (
      <Box sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {emptyLabel}
        </Typography>
      </Box>
    );
  }

  // render

  return (
    <BoxFlexVStretch>
      <Box sx={{ display: "flex", alignItems: "center", p: 0.5, pl: 1 }}>
        <IconButton onClick={handleBack}>
          <Back />
        </IconButton>
        <Box sx={{ ml: 1 }}>
          <Typography variant="caption" color="text.secondary">
            Sélection
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {title}
          </Typography>
        </Box>
      </Box>

      <Box sx={{ p: 2, display: "flex", flexDirection: "column", gap: 2 }}>
        <FormControlLabel
          control={
            <Checkbox checked={isIso} onChange={handleIsoChange} size="small" />
          }
          label={<Typography variant="body2">{isoLabel}</Typography>}
        />

        {isIso ? (
          <FieldHeight
            label={heightLabel}
            value={pointA.offsetTop}
            resetKey={line.id}
            onCommit={handleIsoHeightCommit}
          />
        ) : (
          <>
            <FieldHeight
              label={`Point 1 — ${heightLabel}`}
              value={pointA.offsetTop}
              resetKey={line.id}
              onCommit={(h) => handlePointHeightCommit(pointA.id, h)}
            />
            <FieldHeight
              label={`Point 2 — ${heightLabel}`}
              value={pointB.offsetTop}
              resetKey={line.id}
              onCommit={(h) => handlePointHeightCommit(pointB.id, h)}
            />
          </>
        )}

        <Button
          variant="outlined"
          color="error"
          size="small"
          startIcon={<Delete />}
          onClick={handleDelete}
        >
          {deleteLabel}
        </Button>
      </Box>
    </BoxFlexVStretch>
  );
}
