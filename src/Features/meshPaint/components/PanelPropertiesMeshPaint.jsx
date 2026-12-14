import { useDispatch, useSelector } from "react-redux";

import { requestMeshPaintFocus } from "Features/meshPaint/meshPaintSlice";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  Button,
  Chip,
  IconButton,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  ArrowBack as Back,
  CenterFocusStrong as FocusIcon,
  DeleteOutline as DeleteIcon,
} from "@mui/icons-material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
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

const sectionTitleSx = {
  px: 1.5,
  py: 0.75,
  bgcolor: "panel.sectionBg",
  borderTop: "1px solid",
  borderBottom: "1px solid",
  borderColor: "panel.border",
};

const rowSx = {
  display: "flex",
  alignItems: "baseline",
  justifyContent: "space-between",
  gap: 2,
};

// Keyboard badge of a hotkey hint.
function KeyBadge({ children }) {
  return (
    <Typography
      component="span"
      variant="caption"
      color="text.secondary"
      sx={{
        px: 0.5,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 0.75,
        lineHeight: 1.4,
        fontFamily: "monospace",
      }}
    >
      {children}
    </Typography>
  );
}

function RowInfo({ label, children }) {
  return (
    <Box sx={rowSx}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" noWrap sx={{ fontWeight: 500, minWidth: 0 }}>
        {children}
      </Typography>
    </Box>
  );
}

// Properties of ONE painted part (« Pinceau », db.meshPaints) selected on its
// own — sub-selection of its host annotation (meshPaintPartId), set by a 3D
// click on the paint. Under the header: the « Annotation hôte » section, with
// a button selecting the host (keyboard: Tab, see
// useCycleSelectionHotkeyInThreedEditor); then the part's template, kind,
// side and quantity, and its removal. The back arrow returns to the host's
// own panel.
export default function PanelPropertiesMeshPaint() {
  const dispatch = useDispatch();

  // strings

  const captionS = "Partie peinte";
  const fallbackTitleS = "Peinture 3D";
  const hostTitleS = "Annotation hôte";
  const hostFallbackS = "Annotation";
  const selectHostS = "Sélectionner";
  const hostHintS = "Raccourci clavier pour atteindre l'annotation hôte :";
  const tabS = "Tab";
  const partTitleS = "Partie";
  const templateS = "Modèle";
  const listingS = "Liste";
  const kindS = "Type";
  const sideS = "Côté";
  const qtyS = "Quantité";
  const focusS = "Zoomer sur la partie peinte";
  const deleteS = "Retirer la peinture";
  const deleteHintS =
    "Seule la peinture est retirée (Suppr) : l'annotation hôte est conservée.";
  const orphanS = "Orpheline";
  const orphanHintS =
    "La partie peinte n'existe plus sur l'objet : elle n'est pas comptée.";
  const conflictS = "Doublon";
  const conflictHintS =
    "Partie aussi peinte par un modèle plus récent : elle n'est pas comptée.";
  const staleS = "À vérifier";
  const emptyS = "Partie peinte introuvable";

  // data

  const { paintId, part, canDelete } = useSelectedMeshPaint();
  const spriteImage = useAnnotationSpriteImage();
  const isThreedEditor = useSelector((s) =>
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );

  // helpers

  const display = part ? getMeshPaintPartDisplay(part, formatQtyValue) : null;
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
    <BoxFlexVStretch>
      <Box sx={{ display: "flex", alignItems: "center", p: 0.5, pl: 1 }}>
        <IconButton onClick={handleBack}>
          <Back />
        </IconButton>
        <Box sx={{ ml: 1, flex: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary">
            {captionS}
          </Typography>
          <Typography variant="body2" noWrap sx={{ fontWeight: "bold" }}>
            {part?.template?.label ?? fallbackTitleS}
          </Typography>
        </Box>
        {part && isThreedEditor && (
          <Tooltip title={focusS}>
            <IconButton size="small" onClick={handleFocus}>
              <FocusIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* Host annotation */}
      <Box sx={sectionTitleSx}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {hostTitleS}
        </Typography>
      </Box>
      <Box
        sx={{
          px: 1.5,
          py: 1,
          display: "flex",
          flexDirection: "column",
          gap: 0.75,
          bgcolor: "background.paper",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
            {hostLabel}
          </Typography>
          <Button
            size="small"
            variant="outlined"
            onClick={handleBack}
            sx={{ textTransform: "none", flexShrink: 0 }}
          >
            {selectHostS}
          </Button>
        </Box>
        <Typography variant="caption" color="text.secondary">
          {hostHintS} <KeyBadge>{tabS}</KeyBadge>
        </Typography>
      </Box>

      {/* Part */}
      <Box sx={sectionTitleSx}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {partTitleS}
        </Typography>
      </Box>
      {!part && (
        <Box sx={{ p: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        </Box>
      )}
      {part && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            display: "flex",
            flexDirection: "column",
            gap: 1,
            bgcolor: "background.paper",
          }}
        >
          <Box sx={rowSx}>
            <Typography variant="body2" color="text.secondary">
              {templateS}
            </Typography>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                minWidth: 0,
              }}
            >
              {part.template && (
                <AnnotationTemplateIcon
                  template={part.template}
                  size={16}
                  spriteImage={spriteImage}
                />
              )}
              <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                {part.template?.label ?? "-?-"}
              </Typography>
            </Box>
          </Box>
          <RowInfo label={listingS}>{part.listingName}</RowInfo>
          <RowInfo label={kindS}>{display.kindS}</RowInfo>
          {display.sideS && <RowInfo label={sideS}>{display.sideS}</RowInfo>}
          <Box sx={rowSx}>
            <Typography variant="body2" color="text.secondary">
              {qtyS}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                fontFamily: "monospace",
                fontWeight: 500,
                textDecoration: part.isCounted ? "none" : "line-through",
              }}
            >
              {display.qtyS}
            </Typography>
          </Box>

          {(part.isOrphan || part.isConflict || part.isStale) && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
              <Box sx={{ display: "flex", gap: 0.5 }}>
                {part.isOrphan && (
                  <Chip label={orphanS} size="small" color="warning" />
                )}
                {part.isConflict && (
                  <Chip label={conflictS} size="small" color="warning" />
                )}
                {part.isStale && !part.isConflict && (
                  <Chip label={staleS} size="small" color="info" />
                )}
              </Box>
              {part.isOrphan && (
                <Typography variant="caption" color="text.secondary">
                  {orphanHintS}
                </Typography>
              )}
              {part.isConflict && (
                <Typography variant="caption" color="text.secondary">
                  {conflictHintS}
                </Typography>
              )}
            </Box>
          )}

          {canDelete && (
            <Box
              sx={{ display: "flex", flexDirection: "column", gap: 0.5, mt: 1 }}
            >
              <Button
                variant="outlined"
                color="error"
                size="small"
                startIcon={<DeleteIcon />}
                onClick={handleDelete}
                sx={{ textTransform: "none", alignSelf: "flex-start" }}
              >
                {deleteS}
              </Button>
              <Typography variant="caption" color="text.secondary">
                {deleteHintS}
              </Typography>
            </Box>
          )}
        </Box>
      )}
    </BoxFlexVStretch>
  );
}
