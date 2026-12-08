import { useState } from "react";

import {
  Box,
  IconButton,
  InputBase,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  DragIndicator as GripIcon,
  DeleteOutline as DeleteIcon,
} from "@mui/icons-material";

import useSelectedAnnotation from "Features/annotations/hooks/useSelectedAnnotation";
import IconOffsetZone from "Features/icons/IconOffsetZone";

import FieldOffsetZoneOffset from "./FieldOffsetZoneOffset";
import useOffsetZoneActions from "../hooks/useOffsetZoneActions";
import { OFFSET_ZONE_COLOR } from "../utils/offsetZonePredicates";

// Compact edit toolbar of an offset zone ("zone décalée"): the zone is a
// template-less mask of the base map, so the template-centric
// ToolbarEditAnnotation does not apply. Rows: identity · name · shift along
// the normal of the base map (meters) · delete.
// `zone` / `onDelete` / `helper`: the toolbar of a zone that is not the
// selected annotation (a segment of a base map trace, see
// PopperBaseMapTraceSegment).
export default function ToolbarEditOffsetZone({
  onDragStart,
  zone = null,
  onDelete = null,
  helper = null,
}) {
  // strings

  const titleS = "Zone décalée";
  const labelS = "Nom";
  const placeholderS = "Z-01";
  const deleteS = "Supprimer la zone";
  const helperS = "O : ouverture · M : déplacer (3D : le long de la normale)";

  // data

  const selectedZone = useSelectedAnnotation();
  const selectedAnnotation = zone ?? selectedZone;
  const actions = useOffsetZoneActions(selectedAnnotation);

  // state

  const [labelDraft, setLabelDraft] = useState(null);

  // helpers

  if (!selectedAnnotation) return null;

  const rowSx = {
    px: 1.25,
    py: 0.75,
    borderTop: "1px solid",
    borderColor: "divider",
  };

  // handlers

  async function handleLabelCommit() {
    if (labelDraft == null) return;
    await actions.commitLabel(labelDraft);
    setLabelDraft(null);
  }

  // render

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}
    >
      <Paper
        elevation={6}
        sx={{ borderRadius: 3, overflow: "hidden", minWidth: 260 }}
      >
        {/* Row 1 - identity (draggable) */}
        <Box
          onMouseDown={onDragStart}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            px: 1.25,
            py: 0.75,
            cursor: "grab",
            borderLeft: "4px solid",
            borderColor: OFFSET_ZONE_COLOR,
          }}
        >
          <GripIcon sx={{ fontSize: 16, color: "text.disabled" }} />
          <IconOffsetZone sx={{ fontSize: 18, color: OFFSET_ZONE_COLOR }} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {titleS}
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <Tooltip title={deleteS} arrow>
            <IconButton
              size="small"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={onDelete ?? actions.deleteZone}
            >
              <DeleteIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        </Box>

        {/* Row 2 - name of the zone */}
        <Box sx={{ ...rowSx, display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {labelS}
          </Typography>
          <InputBase
            value={labelDraft ?? actions.label}
            placeholder={placeholderS}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={handleLabelCommit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") handleLabelCommit();
            }}
            sx={{
              flex: 1,
              fontSize: "0.875rem",
              px: 1,
              py: 0.25,
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 1,
            }}
          />
        </Box>

        {/* Row 3 - shift along the normal */}
        <Box sx={rowSx}>
          <FieldOffsetZoneOffset
            value={actions.zoneOffset}
            onCommit={actions.commitOffset}
          />
        </Box>

        {/* Row 4 - hints */}
        <Box sx={rowSx}>
          <Typography variant="caption" color="text.secondary">
            {helper ?? helperS}
          </Typography>
        </Box>
      </Paper>
    </Box>
  );
}
