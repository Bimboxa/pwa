import { useDispatch } from "react-redux";

import { setSubSelection } from "Features/selection/selectionSlice";

import { Box, IconButton, Switch, Tooltip, Typography } from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutline";

import FieldAnnotationHeight from "Features/annotations/components/FieldAnnotationHeight";

import useSelectedInnerLineData from "Features/innerLines/hooks/useSelectedInnerLineData";
import setInnerLineIsoHeightService from "Features/innerLines/services/setInnerLineIsoHeightService";
import deleteInnerLinesService from "Features/innerLines/services/deleteInnerLinesService";
import commitPointsOffsetsService from "Features/threedVertexOffset/services/commitPointsOffsetsService";

// Inline editor row of the sub-selected inner line of a POLYGON (2D or 3D
// editor): heights (m, offsetTop) of its two ends — a single one when the
// line is level —, the isoHeight switch and the deletion. Same persistence
// as PanelPropertiesInnerLine.
export default function ToolbarEditInnerLine({ accentColor }) {
  const dispatch = useDispatch();

  // strings

  const levelLabel = "Niveau";
  const levelTooltip =
    "Courbe de niveau : les deux extrémités restent à la même hauteur";
  const deleteTooltip = "Supprimer la ligne intérieure";

  // data

  const { annotation, line, pointA, pointB } = useSelectedInnerLineData();

  // helpers

  const annotationId = annotation?.id;
  const isIso = Boolean(line?.isoHeight);
  // FieldAnnotationHeight reads `[field]` on the object it is given, and
  // resets its draft when the `id` changes.
  const record = {
    id: `${annotationId}::INNER_LINE::${line?.id}`,
    heightA: pointA?.offsetTop ?? 0,
    heightB: pointB?.offsetTop ?? 0,
  };

  // handlers

  function handleIsoChange(e) {
    setInnerLineIsoHeightService({
      annotationId,
      lineId: line.id,
      isoHeight: e.target.checked,
      // Level on the height DISPLAYED for point 1: on a ramped polygon it
      // comes from the slope lines, not from the stored offsetTop.
      ...(e.target.checked ? { height: Number(record.heightA) || 0 } : {}),
    });
  }

  function handleHeightChange(pointId, value) {
    const height = Number(value) || 0;
    if (isIso) {
      setInnerLineIsoHeightService({ annotationId, lineId: line.id, height });
    } else {
      commitPointsOffsetsService({
        annotationId,
        offsetsByPointId: { [pointId]: { offsetTop: height } },
      });
    }
  }

  async function handleDelete() {
    await deleteInnerLinesService({ annotationId, lineIds: [line.id] });
    dispatch(setSubSelection({ partId: null, partType: null }));
  }

  // render

  if (!line || !pointA || !pointB) return null;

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
      <Tooltip title={isIso ? "Hauteur (m)" : "Hauteur du point 1 (m)"}>
        <Box>
          <FieldAnnotationHeight
            annotation={record}
            field="heightA"
            label={isIso ? "haut" : "haut 1"}
            onChange={(o) => handleHeightChange(pointA.id, o?.heightA)}
            commitOnBlur
          />
        </Box>
      </Tooltip>
      {!isIso && (
        <Tooltip title="Hauteur du point 2 (m)">
          <Box>
            <FieldAnnotationHeight
              annotation={record}
              field="heightB"
              label="haut 2"
              onChange={(o) => handleHeightChange(pointB.id, o?.heightB)}
              commitOnBlur
            />
          </Box>
        </Tooltip>
      )}

      <Box sx={{ flex: 1 }} />

      <Tooltip title={levelTooltip}>
        <Box sx={{ display: "flex", alignItems: "center", p: 0.5 }}>
          <Typography variant="body2" color="text.secondary" noWrap>
            {levelLabel}
          </Typography>
          <Switch
            size="small"
            checked={isIso}
            onChange={handleIsoChange}
            onMouseDown={(e) => e.stopPropagation()}
          />
        </Box>
      </Tooltip>
      <Tooltip title={deleteTooltip}>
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
