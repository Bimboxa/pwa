import { useDispatch, useSelector } from "react-redux";

import { requestMeshPaintFocus } from "Features/meshPaint/meshPaintSlice";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  IconButton,
  Link,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  CenterFocusStrong as FocusIcon,
  Close as CloseIcon,
  DeleteOutline as DeleteIcon,
  DragIndicator as GripIcon,
} from "@mui/icons-material";

import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";

import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useSelectedMeshPaint from "Features/meshPaint/hooks/useSelectedMeshPaint";

import {
  deleteSelectedMeshPaint,
  selectMeshPaintHost,
} from "Features/meshPaint/services/meshPaintSelection";
import { getMeshPaintPartDisplay } from "Features/meshPaint/utils/getMeshPaintSideLabel";
import { formatQtyValue } from "Features/annotations/utils/mergePaintedQtiesIntoTemplateQties";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

const rowSx = {
  display: "flex",
  alignItems: "center",
  px: 1.25,
  py: 0.5,
  gap: 1,
  borderBottom: "1px solid",
  borderColor: "divider",
};

const iconButtonSx = {
  flexShrink: 0,
  color: "text.disabled",
  "&:hover": { bgcolor: "action.hover", color: "text.primary" },
};

// Edit toolbar shown instead of the annotation one while ONE painted part
// (« Pinceau », db.meshPaints) of the annotation is selected (sub-selection
// meshPaintPartId, set by a 3D click on the paint): the painting template,
// "Face · Côté ← · 4,50 m²" / "Arête · 3,20 ml", the host (click = select it,
// like Tab), the 3D focus and the removal of the paint. The close button
// returns to the host's toolbar.
export default function ToolbarEditMeshPaint({ onDragStart }) {
  const dispatch = useDispatch();

  // strings

  const captionS = "Partie peinte";
  const fallbackTitleS = "Peinture 3D";
  const backS = "Revenir à l'annotation hôte (Tab)";
  const paintedOnS = "peint sur";
  const hostFallbackS = "Annotation";
  const selectHostS = "Sélectionner l'annotation hôte (Tab)";
  const focusS = "Zoomer sur la partie peinte";
  const deleteS = "Retirer la peinture (Suppr)";

  // data

  const { paintId, part, canDelete } = useSelectedMeshPaint();
  const spriteImage = useAnnotationSpriteImage();
  const isThreedEditor = useSelector((s) =>
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );

  // helpers

  const display = part ? getMeshPaintPartDisplay(part, formatQtyValue) : null;
  const partS = display
    ? [display.kindS, display.sideS].filter(Boolean).join(" · ")
    : "";
  const hostLabel =
    part?.host?.label || part?.host?.templateLabel || hostFallbackS;

  // handlers

  function handleBack() {
    selectMeshPaintHost(dispatch);
  }

  function handleFocus() {
    dispatch(requestMeshPaintFocus(paintId));
  }

  function handleDelete() {
    deleteSelectedMeshPaint({ dispatch, paintId });
  }

  // render

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}
    >
      <Paper
        elevation={6}
        sx={{ borderRadius: 3, overflow: "hidden", minWidth: 280 }}
      >
        <Box
          onMouseDown={onDragStart}
          sx={{
            ...rowSx,
            py: 0.75,
            gap: 0.75,
            cursor: "grab",
            userSelect: "none",
            "&:active": { cursor: "grabbing" },
          }}
        >
          <GripIcon
            fontSize="small"
            sx={{ color: "text.disabled", flexShrink: 0 }}
          />
          {part?.template && (
            <AnnotationTemplateIcon
              template={part.template}
              size={16}
              spriteImage={spriteImage}
            />
          )}
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", fontSize: "0.7rem", flexShrink: 0 }}
          >
            {captionS}
          </Typography>
          <Typography
            variant="body2"
            noWrap
            sx={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: "0.8rem" }}
          >
            {part?.template?.label ?? fallbackTitleS}
          </Typography>
          <Tooltip title={backS}>
            <IconButton
              size="small"
              onClick={handleBack}
              onMouseDown={(e) => e.stopPropagation()}
              sx={iconButtonSx}
            >
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        </Box>

        {display && (
          <Box sx={rowSx}>
            <Typography variant="caption" color="text.secondary">
              {partS}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Typography
              variant="caption"
              sx={{
                fontFamily: "monospace",
                color: "warning.main",
                fontWeight: 500,
                textDecoration: part.isCounted ? "none" : "line-through",
              }}
            >
              {display.qtyS}
            </Typography>
          </Box>
        )}

        <Box sx={{ ...rowSx, borderBottom: "none", py: 0.25, pr: 0.75 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ minWidth: 0 }}
          >
            {`${paintedOnS} `}
            <Tooltip title={selectHostS}>
              <Link
                component="button"
                type="button"
                underline="hover"
                onClick={handleBack}
                sx={{ fontSize: "inherit", verticalAlign: "baseline" }}
              >
                {hostLabel}
              </Link>
            </Tooltip>
          </Typography>
          <Box sx={{ flex: 1 }} />
          {part && isThreedEditor && (
            <Tooltip title={focusS}>
              <IconButton size="small" onClick={handleFocus} sx={iconButtonSx}>
                <FocusIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          )}
          {canDelete && (
            <Tooltip title={deleteS}>
              <IconButton
                size="small"
                onClick={handleDelete}
                sx={{
                  color: "text.disabled",
                  "&:hover": { bgcolor: "error.lighter", color: "error.main" },
                }}
              >
                <DeleteIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Paper>
    </Box>
  );
}
