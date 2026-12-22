import { useState } from "react";

import { useDispatch } from "react-redux";

import { hideAnnotations } from "Features/hiddenAnnotations/hiddenAnnotationsSlice";
import { clearSelection } from "Features/selection/selectionSlice";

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
  Visibility as VisibilityIcon,
} from "@mui/icons-material";

import useSelectedAnnotation from "Features/annotations/hooks/useSelectedAnnotation";

import ButtonFitWallsToLevelPlanes from "./ButtonFitWallsToLevelPlanes";
import FieldLevelPlaneHeight from "./FieldLevelPlaneHeight";
import FieldLevelPlaneKind from "./FieldLevelPlaneKind";
import IconLevelPlane from "./IconLevelPlane";
import useLevelPlaneActions from "../hooks/useLevelPlaneActions";
import {
  LEVEL_PLANE_COLOR,
  LEVEL_PLANE_LABEL,
  getLevelPlaneHeight,
} from "../utils/levelPlanePredicates";

// Compact edit toolbar of a level plane ("plan de niveau"): a templateless
// sheet, so the template-centric ToolbarEditAnnotation does not apply. Rows:
// identity (+ eye: session hide of the plane, as « Masquer l'annotation » —
// shown back from the manager) · name · kind (surface / sous-face) · height · fit the walls.
export default function ToolbarEditLevelPlane({ onDragStart }) {
  const dispatch = useDispatch();

  // strings

  const labelS = "Nom";
  const placeholderS = "PN-01";
  const kindS = "Type";
  const hideS = "Masquer le plan de niveau";
  const deleteS = "Supprimer le plan de niveau";
  const helperS = "Pente : commande « Ajouter une pente »";

  // data

  const plane = useSelectedAnnotation();
  const actions = useLevelPlaneActions();

  // state

  const [labelDraft, setLabelDraft] = useState(null);

  // helpers

  if (!plane) return null;

  const color = LEVEL_PLANE_COLOR;
  const rowSx = {
    px: 1.25,
    py: 0.75,
    borderTop: "1px solid",
    borderColor: "divider",
  };

  // handlers

  // a hidden plane leaves the selection, as with « Masquer l'annotation »
  function handleHide() {
    dispatch(hideAnnotations([plane.id]));
    dispatch(clearSelection());
  }

  async function handleLabelCommit() {
    if (labelDraft == null) return;
    await actions.commitLabel(plane, labelDraft);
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
            borderColor: color,
          }}
        >
          <GripIcon sx={{ fontSize: 16, color: "text.disabled" }} />
          <IconLevelPlane sx={{ fontSize: 18, color }} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {LEVEL_PLANE_LABEL}
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <Tooltip title={hideS} arrow>
            <IconButton
              size="small"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleHide}
            >
              <VisibilityIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={deleteS} arrow>
            <IconButton
              size="small"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => actions.deletePlane(plane, { wasSelected: true })}
            >
              <DeleteIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        </Box>

        {/* Row 2 - name */}
        <Box sx={{ ...rowSx, display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {labelS}
          </Typography>
          <InputBase
            value={labelDraft ?? plane.label ?? ""}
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

        {/* Row 3 - kind */}
        <Box sx={{ ...rowSx, display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {kindS}
          </Typography>
          <FieldLevelPlaneKind
            plane={plane}
            onChange={(kind) => actions.commitKind(plane, kind)}
          />
        </Box>

        {/* Row 4 - height */}
        <Box sx={rowSx}>
          <FieldLevelPlaneHeight
            value={getLevelPlaneHeight(plane)}
            onCommit={(value) => actions.commitHeight(plane, value)}
          />
        </Box>

        {/* Row 5 - fit the walls + hint */}
        <Box
          sx={{ ...rowSx, display: "flex", flexDirection: "column", gap: 0.5 }}
        >
          <ButtonFitWallsToLevelPlanes
            planeIds={[plane.id]}
            baseMapId={plane.baseMapId}
            fullWidth
          />
          <Typography variant="caption" color="text.secondary">
            {helperS}
          </Typography>
        </Box>
      </Paper>
    </Box>
  );
}
