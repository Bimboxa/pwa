import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import {
  setLinkingBusinessObjectId,
  setLinkingMode,
  setLinkingPartType,
  setLinkingTool,
} from "../businessObjectsSlice";

import {
  Box,
  IconButton,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import CloseIcon from "@mui/icons-material/Close";
import { Category, FormatPaint, Timeline } from "@mui/icons-material";

import db from "App/db/db";

import IconAnnotationLinkAdd from "Features/icons/IconAnnotationLinkAdd";
import IconAnnotationLinkRemove from "Features/icons/IconAnnotationLinkRemove";
import SectionShortcutHelpers from "Features/annotations/components/SectionShortcutHelpers";
import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import usePanelDrag from "Features/layout/hooks/usePanelDrag";
import ToggleEdgeScope from "Features/meshPaint/components/ToggleEdgeScope";
import useRelsBusinessObjectAnnotation from "../hooks/useRelsBusinessObjectAnnotation";
import useBusinessObjectPartLinks from "../hooks/useBusinessObjectPartLinks";

import getBusinessObjectTypeOfListing from "../utils/getBusinessObjectTypeOfListing";
import { getExcludedAnnotationIds } from "../utils/excludedAnnotationIds";
import { getLinkedTemplateIds } from "../utils/linkedTemplateIds";
import { LINK_TOOL } from "../utils/linkToolSelectors";
import { softGradientCardSx } from "Features/dashboard/utils/dashboardStyles";

const TOGGLE_SX = {
  textTransform: "none",
  py: 0.25,
  px: 1,
  gap: 0.5,
  fontSize: "0.72rem",
  lineHeight: 1.4,
};

// ---------------------------------------------------------------------------
// PopperLinkBusinessObjectHelper — floating helper shown while the
// business-object picking mode is armed (LINK: annotation clicks toggle a
// rel; EXCLUDE: they toggle an exclusion from the "Lien par gabarit").
// It carries the link tools, from the widest to the most precise — Gabarit
// (a click links the whole template of the clicked annotation; the helper
// lists the templates already linked), Annotation, Pinceau (a click links one
// face / edge of an annotation, utils/businessObjectPartLinks) — and their
// flavour, Inclure / Exclure.
//
// Rendered by the helper chain of PopperMapListings IN PLACE of the listings
// panel — the PopperDrawingHelper pattern (same card, drag handle and exit
// cross), in the 2D editor and in the 3D editor of the business-objects
// modules alike. Self-guards on the linkingBusinessObjectId flag.
// ---------------------------------------------------------------------------

export default function PopperLinkBusinessObjectHelper() {
  const dispatch = useDispatch();

  // data

  const linkingBusinessObjectId = useSelector(
    (s) => s.businessObjects.linkingBusinessObjectId
  );
  const isExcludeMode = useSelector(
    (s) => s.businessObjects.linkingMode === "EXCLUDE"
  );
  const linkingByTemplate = useSelector(
    (s) => s.businessObjects.linkingByTemplate
  );
  const linkingPartType = useSelector((s) => s.businessObjects.linkingPartType);
  const tool = linkingPartType
    ? LINK_TOOL.PART
    : linkingByTemplate
      ? LINK_TOOL.TEMPLATE
      : LINK_TOOL.ANNOTATION;
  const isBrush = tool === LINK_TOOL.PART;
  const isByTemplate = tool === LINK_TOOL.TEMPLATE;
  const isEdgeBrush = linkingPartType === "EDGE";
  const businessObjectsUpdatedAt = useSelector(
    (s) => s.businessObjects.businessObjectsUpdatedAt
  );

  const businessObject = useLiveQuery(async () => {
    if (!linkingBusinessObjectId) return null;
    const o = await db.businessObjects.get(linkingBusinessObjectId);
    return o && !o.deletedAt ? o : null;
  }, [linkingBusinessObjectId, businessObjectsUpdatedAt]);

  const { value: rels } = useRelsBusinessObjectAnnotation({
    businessObjectId: linkingBusinessObjectId,
  });
  // parts linked with the brush (queried only while the brush is the tool)
  const partLinks = useBusinessObjectPartLinks({
    businessObjectId: linkingBusinessObjectId,
    enabled: isBrush && Boolean(linkingBusinessObjectId),
  });

  // templates linked by template (shown while the switch is on), in link
  // order; a deleted template is dropped
  const linkedTemplateIdsKey = getLinkedTemplateIds(businessObject).join(",");
  const linkedTemplates = useLiveQuery(async () => {
    if (!isByTemplate || !linkedTemplateIdsKey) return [];
    const templates = await db.annotationTemplates.bulkGet(
      linkedTemplateIdsKey.split(",")
    );
    return templates.filter((t) => t && !t.deletedAt);
  }, [isByTemplate, linkedTemplateIdsKey]);
  const spriteImage = useAnnotationSpriteImage();

  // the object's listing type says whether the object carries a color
  // (listingsById = Dexie mirror kept by dexieSyncService)
  const listing = useSelector((s) =>
    businessObject?.listingId
      ? (s.listings.listingsById?.[businessObject.listingId] ?? null)
      : null
  );
  const hasColor = Boolean(
    getBusinessObjectTypeOfListing(listing).features?.color
  );

  // state

  const { position, isDragging, handleMouseDown } = usePanelDrag();

  // helpers

  const brushMode = isExcludeMode ? "EXCLUDE" : "INCLUDE";
  const count = isBrush
    ? partLinks.filter((part) => part.mode === brushMode).length
    : isByTemplate
      ? (linkedTemplates?.length ?? 0)
      : isExcludeMode
        ? getExcludedAnnotationIds(businessObject).length
        : (rels?.length ?? 0);
  const plural = count > 1 ? "s" : "";

  // strings

  const modeS = isExcludeMode ? "Exclusion" : "Liaison";
  const titleS = `${modeS} — ${businessObject?.label ?? ""}`;
  const partS = isEdgeBrush ? "une arête" : "une face";
  let instructionS;
  if (isBrush) {
    instructionS = isExcludeMode
      ? `Cliquez sur ${partS} d'une annotation liée à l'ouvrage pour la retirer du calcul, un second clic la réintègre.`
      : `Cliquez sur ${partS} d'une annotation pour la lier seule à l'ouvrage, un second clic la délie.`;
  } else if (isByTemplate) {
    instructionS = isExcludeMode
      ? "Cliquez sur une annotation pour délier son gabarit de l'ouvrage."
      : "Cliquez sur une annotation pour lier son gabarit à l'ouvrage : toutes ses annotations, présentes et futures.";
  } else {
    instructionS = isExcludeMode
      ? "Cliquez sur une annotation d'un gabarit lié pour l'exclure du calcul, un second clic la réintègre."
      : "Cliquez sur une annotation pour la lier à l'ouvrage, un second clic la délie.";
  }
  const countS = isBrush
    ? `${count} partie${plural} ${isExcludeMode ? "exclue" : "liée"}${plural}`
    : isByTemplate
      ? `${count} gabarit${plural} relié${plural}`
      : isExcludeMode
        ? `${count} annotation${plural} exclue${plural}`
        : `${count} annotation${plural} liée${plural}`;
  const toolS = "Outil de liaison";
  const templateS = "Gabarit";
  const annotationS = "Annotation";
  const brushS = "Pinceau";
  const includeS = "Inclure";
  const excludeS = "Exclure";
  const facesS = "Faces";
  const edgesS = "Arêtes";
  const escapeS = isExcludeMode
    ? "Quitter le mode exclusion"
    : "Quitter le mode liaison";

  // the edge scope is read by the 3D brush only: a 2D click links one segment
  const isMapViewer = useSelector((s) => s.viewers.selectedViewerKey === "MAP");

  // handlers

  function handleExit() {
    dispatch(setLinkingBusinessObjectId(null));
  }

  // The toggles are buttons: left focused, they would swallow the editors'
  // Escape and Space — blurred after each pick.
  function handleToolChange(e, next) {
    e.currentTarget?.blur?.();
    if (next) dispatch(setLinkingTool(next));
  }

  function handleModeChange(e, next) {
    e.currentTarget?.blur?.();
    if (next) dispatch(setLinkingMode(next));
  }

  function handlePartTypeChange(e, next) {
    e.currentTarget?.blur?.();
    if (next) dispatch(setLinkingPartType(next));
  }

  // render

  if (!linkingBusinessObjectId || !businessObject) return null;

  const ModeIcon = isExcludeMode
    ? IconAnnotationLinkRemove
    : IconAnnotationLinkAdd;

  return (
    <Paper
      elevation={4}
      data-capture-hide
      sx={(theme) => ({
        ...softGradientCardSx(theme.palette.secondary.main),
        position: "absolute",
        top: 16,
        left: 16,
        zIndex: 10,
        width: "fit-content",
        maxWidth: 400,
        display: "flex",
        flexDirection: "column",
        borderRadius: 2,
        transform: `translate(${position.x}px, ${position.y}px)`,
        transition: isDragging.current ? "none" : "transform 0.1s ease-out",
      })}
    >
      {/* Drag handle header — the X stops the mousedown so it never drags */}
      <Box
        onMouseDown={handleMouseDown}
        sx={(theme) => ({
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          pl: 1,
          pr: 0.75,
          py: 0.5,
          borderBottom: `1px solid ${alpha(theme.palette.secondary.main, 0.18)}`,
          cursor: "grab",
          "&:active": { cursor: "grabbing" },
          userSelect: "none",
        })}
      >
        <DragIndicatorIcon fontSize="small" sx={{ color: "panel.textLight" }} />
        <ModeIcon sx={{ fontSize: 16, color: "secondary.main" }} />
        <Typography
          variant="body2"
          noWrap
          sx={{ flex: 1, fontWeight: 500, color: "panel.textMuted" }}
        >
          {titleS}
        </Typography>
        <IconButton
          size="small"
          title={escapeS}
          aria-label={escapeS}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleExit}
          sx={(theme) => ({
            color: "secondary.main",
            bgcolor: alpha(theme.palette.secondary.main, 0.1),
            "&:hover": { bgcolor: alpha(theme.palette.secondary.main, 0.22) },
          })}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box
        sx={{
          px: 1.5,
          py: 1,
          display: "flex",
          flexDirection: "column",
          gap: 1,
        }}
      >
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            color="secondary"
            value={tool}
            onChange={handleToolChange}
            aria-label={toolS}
          >
            <ToggleButton value={LINK_TOOL.TEMPLATE} sx={TOGGLE_SX}>
              <Category sx={{ fontSize: 14 }} />
              {templateS}
            </ToggleButton>
            <ToggleButton value={LINK_TOOL.ANNOTATION} sx={TOGGLE_SX}>
              <Timeline sx={{ fontSize: 14 }} />
              {annotationS}
            </ToggleButton>
            <ToggleButton value={LINK_TOOL.PART} sx={TOGGLE_SX}>
              <FormatPaint sx={{ fontSize: 14 }} />
              {brushS}
            </ToggleButton>
          </ToggleButtonGroup>
          <ToggleButtonGroup
            size="small"
            exclusive
            color="secondary"
            value={isExcludeMode ? "EXCLUDE" : "LINK"}
            onChange={handleModeChange}
          >
            <ToggleButton value="LINK" sx={TOGGLE_SX}>
              {includeS}
            </ToggleButton>
            <ToggleButton value="EXCLUDE" sx={TOGGLE_SX}>
              {excludeS}
            </ToggleButton>
          </ToggleButtonGroup>
          {isBrush && (
            <ToggleButtonGroup
              size="small"
              exclusive
              color="secondary"
              value={linkingPartType}
              onChange={handlePartTypeChange}
            >
              <ToggleButton value="FACE" sx={TOGGLE_SX}>
                {facesS}
              </ToggleButton>
              <ToggleButton value="EDGE" sx={TOGGLE_SX}>
                {edgesS}
              </ToggleButton>
            </ToggleButtonGroup>
          )}
          {/* what one click on an edge covers — the « Pinceau »'s own toggle
              (same setting): segment / continuous edges / whole annotation */}
          {isBrush && linkingPartType === "EDGE" && !isMapViewer && (
            <ToggleEdgeScope />
          )}
        </Box>

        <Typography variant="caption" color="text.secondary">
          {instructionS}
        </Typography>

        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          {hasColor && (
            <Box
              sx={{
                width: 10,
                height: 10,
                minWidth: 10,
                borderRadius: "2px",
                bgcolor: businessObject.color,
              }}
            />
          )}
          <Typography variant="caption" sx={{ fontWeight: 600 }}>
            {countS}
          </Typography>
        </Box>

        {isByTemplate && linkedTemplates?.length > 0 && (
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 0.5,
              maxHeight: 180,
              overflowY: "auto",
            }}
          >
            {linkedTemplates.map((template) => (
              <Box
                key={template.id}
                sx={{ display: "flex", alignItems: "center", gap: 1 }}
              >
                <AnnotationTemplateIcon
                  template={template}
                  size={18}
                  spriteImage={spriteImage}
                />
                <Typography variant="caption" noWrap sx={{ minWidth: 0 }}>
                  {template.label}
                </Typography>
              </Box>
            ))}
          </Box>
        )}

        <SectionShortcutHelpers shortcuts={[{ key: "Esc", label: escapeS }]} />
      </Box>
    </Paper>
  );
}
