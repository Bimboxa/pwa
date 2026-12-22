import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setActiveBusinessObjectId } from "../businessObjectsSlice";
import {
  clearSelection,
  setSelectedItem,
} from "Features/selection/selectionSlice";
import { togglePhaseSelection } from "Features/phasing/phasingSlice";

import {
  Avatar,
  Box,
  Checkbox,
  Chip,
  IconButton,
  ListItemButton,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  DragIndicator,
  DescriptionOutlined,
  MoreHoriz,
  ChevronRight,
  Pentagon,
  Place,
  WarningAmber,
} from "@mui/icons-material";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import useToggleBusinessObjectSolo from "../hooks/useToggleBusinessObjectSolo";
import useUpdateBusinessObject from "../hooks/useUpdateBusinessObject";
import useOpenBusinessObjectDocumentLink from "../hooks/useOpenBusinessObjectDocumentLink";

import SoloIconToggle from "Features/mapEditor/components/SoloIconToggle";
import LegendFillSwatch from "Features/legend/components/LegendFillSwatch";
import ButtonBusinessObjectLinkTool from "./ButtonBusinessObjectLinkTool";
import PopperBusinessObjectQtyGap from "./PopperBusinessObjectQtyGap";
import MenuActionsBusinessObject from "./MenuActionsBusinessObject";
import ChipBusinessObjectState from "./ChipBusinessObjectState";
import selectSelectedBusinessObjectId from "../utils/selectSelectedBusinessObjectId";
import getBusinessObjectQtyLabel from "../utils/getBusinessObjectQtyLabel";
import getBusinessObjectQtyValue from "../utils/getBusinessObjectQtyValue";
import getBusinessObjectGroupQtyRows from "../utils/getBusinessObjectGroupQtyRows";
import getBusinessObjectQtyGap from "../utils/getBusinessObjectQtyGap";
import { getBusinessObjectUnitText } from "../utils/getBusinessObjectQtyKind";
import formatBusinessObjectNumber from "../utils/formatBusinessObjectNumber";
import getHoursRatioUnit from "../utils/getHoursRatioUnit";
import getBusinessObjectTypeOfListing from "../utils/getBusinessObjectTypeOfListing";
import {
  BUSINESS_OBJECT_STATUS,
  isBusinessObjectClosed,
} from "../utils/getBusinessObjectStatus";
import isWholeResourceRel from "../utils/isWholeResourceRel";
import { formatHours, formatHoursRatio } from "../utils/hoursRatioConversions";
import { getRankRowStyle } from "../utils/businessObjectRankStyles";
import selectedBusinessObjectBgcolor from "../utils/selectedBusinessObjectBgcolor";

// Row backgrounds. Title rows: grey band, darker at each TITLE nesting
// level (capped at the 3rd). Object rows: white at every level — the level
// navigation and the indentation carry the hierarchy —, the selected /
// active one tinted with the secondary color (selectedBusinessObjectBgcolor).
const TITLE_BGCOLORS = ["grey.200", "grey.300", "grey.400"];
const OBJECT_BGCOLOR = "background.paper";

// Rows are top-aligned (labels wrap on several lines): the side items are
// centered on the FIRST line of the label. The first line is the height of
// the 24px small icon buttons (16px icon + 4px padding), the slot of the
// template rows; the label's first line is padded down to be centered on it.
const FIRST_LINE_HEIGHT = 24;
const LABEL_LINE_HEIGHT = 20;
// label indentation per depth level (theme spacing), listings with codes
const LABEL_INDENT = 1.5;
// Number column (listings with codes): monospace caption, sized on the
// longest number of the listing so that every row — and every SOLO number
// button — has the same width.
const NUMBER_CHAR_WIDTH = 7.25;
const NUMBER_PADDING = 4;
const NUMBER_MIN_WIDTH = 44;
// swatch cell of the legend-style listings with codes: the SOLO toggle
const SWATCH_SLOT_WIDTH = 24;
const SWATCH_NUMBER_GAP = 4;
const firstLineSx = {
  display: "flex",
  alignItems: "center",
  height: FIRST_LINE_HEIGHT,
  flexShrink: 0,
};
const labelSx = {
  lineHeight: `${LABEL_LINE_HEIGHT}px`,
  pt: `${(FIRST_LINE_HEIGHT - LABEL_LINE_HEIGHT) / 2}px`,
};

export default function BusinessObjectTreeItem({
  businessObject,
  // Row of an annotation group ("Décomposer par groupe" shown as tree rows,
  // expandBusinessObjectsTreeByGroup): `group` = {key, name, isNoGroup}, the
  // row displays `businessObject` narrowed to that group — `label` is its
  // text, `qties` its quantities in the group, `soloAnnotations` its
  // annotations of the group, `asTitle` its title look (group header under a
  // title), `rowKey` its unique key. Same number / color / click / solo as
  // an object row; no dnd, no linking, no status.
  group = null,
  // Row of « Ventiler par liste d'annotations » (copy of the tree under an
  // annotation listing, expandBusinessObjectsTreeByAnnotationListing): key
  // of that annotation listing — `qties`, `linkedAnnotations` and
  // `soloAnnotations` are the object's ones in it, the solo is narrowed to
  // it. `rowKey` is the unique key of the row.
  annotationListingKey = null,
  label = null,
  asTitle = null,
  rowKey = null,
  // depth relative to the displayed level; indents the row only with
  // `indent` (DESCENDANTS mode of the tree, no codes layout)
  depth = 0,
  indent = false,
  // Krnet TreeList drill-down: "N ›" button stepping into the object (its
  // children become the displayed level) — CHILDREN mode only, null hides it
  drillCount = null,
  onDrill,
  // secondary text while searching / filtering: path of the ancestors between
  // the displayed level and the object
  pathLabel,
  // {name, color} of the object's state in the listing's primary Krnet state
  // model, or null
  stateBadge,
  // dnd off while searching / filtering (a filtered order is meaningless)
  dndDisabled = false,
  // hovered drop zone while dragging another row: "BEFORE" | "INSIDE" |
  // "AFTER" (nest under this object), or null
  dropIndicator = null,
  listing,
  // Viewer module: display, solo, linked documents and selection only
  readOnly = false,
  // the listing has codes: flat 3-column rows (code / label / quantity)
  showCodes,
  // length (characters) of the longest number / code of the listing: the
  // number column of every row is that wide
  numberChars = 0,
  // {primary, secondary, initial, color, avatarUrl} | null — Krnet
  // "Aperçu de l'objet" rendering (listing setting listCard), object rows
  // only: avatar + two texts replace the color square + label
  card,
  displayMeta,
  qties,
  // "Décomposer par groupe" (businessObject.splitByGroup): the object's
  // quantities per annotation group ({[groupKey]: qties}) and the scope's
  // groups, sorted — one greyed italic row per group under the object's row
  groupQties,
  annotationGroups,
  // "Décomposer par groupe" on a TITLE row: the breakdown of the rows under
  // it, one section per annotation group (getBusinessObjectGroupSections:
  // [{key, name, rows: [{id, label, depth, qtyLabel}]}]) — a group header
  // then one greyed italic row per descendant, under the title's row
  groupSections,
  linkedAnnotations,
  paintedParts,
  soloAnnotations,
  mainRels,
  mainAnnotations,
  // links to resources (highlighted zones of PDF documents or whole
  // resources), in reading order
  documentRels,
  // rolled-up hours (own + descendants) — PLANNING listings only
  hoursBudget,
  // {total, planned, done, plannedRatio, doneRatio} over the work packages
  // (useTaskPlanningProgress) — PLANNING listings only
  planningProgress,
}) {
  const dispatch = useDispatch();

  // data

  const selectedBusinessObjectId = useSelector(selectSelectedBusinessObjectId);
  const activeBusinessObjectId = useSelector(
    (s) => s.businessObjects.activeBusinessObjectId
  );
  const soloBusinessObjectId = useSelector(
    (s) => s.businessObjects.soloBusinessObjectId
  );
  const soloAnnotationGroupKey = useSelector(
    (s) => s.businessObjects.soloAnnotationGroupKey ?? null
  );
  const soloAnnotationListingKey = useSelector(
    (s) => s.businessObjects.soloAnnotationListingKey ?? null
  );
  const isPhaseSelected = useSelector((s) =>
    s.phasing.selectedPhaseIds.includes(businessObject.id)
  );
  const selectedPhasesCount = useSelector(
    (s) => s.phasing.selectedPhaseIds.length
  );

  const toggleBusinessObjectSolo = useToggleBusinessObjectSolo();
  const openDocumentLink = useOpenBusinessObjectDocumentLink();
  const updateBusinessObject = useUpdateBusinessObject();

  // state

  const [gapAnchor, setGapAnchor] = useState(null);
  const [documentsAnchor, setDocumentsAnchor] = useState(null);
  const [menuAnchor, setMenuAnchor] = useState(null);
  // hover in React state (AnnotationTemplateRow pattern): drives the solo
  // slot affordance
  const [isHovered, setIsHovered] = useState(false);

  // dnd — the whole row is draggable (5px activation keeps clicks working),
  // with a grab handle revealed on hover, like the zones drawer rows.
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: rowKey ?? businessObject.id,
      data: { type: "businessObject", listingId: businessObject.listingId },
      disabled: readOnly || dndDisabled || Boolean(group),
    });

  const sortableStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  // helpers

  const isSelected = selectedBusinessObjectId === businessObject.id;
  const isActive = activeBusinessObjectId === businessObject.id;
  const isGroupRow = Boolean(group);
  const groupKey = group ? group.key : null;
  // an object row and its group rows are soloed apart
  const isSolo =
    soloBusinessObjectId === businessObject.id &&
    soloAnnotationGroupKey === groupKey &&
    soloAnnotationListingKey === annotationListingKey;
  const isTitle = Boolean(asTitle ?? businessObject.isTitle);
  const rowLabel = label ?? businessObject.label;

  const linkedCount = linkedAnnotations?.length ?? 0;
  // an object fed by part links only (faces / edges of annotations linked to
  // ANOTHER object, or to none) has quantities and no linked annotation
  const hasComputedQties = linkedCount > 0 || Boolean(qties);
  // "located" object: main annotation(s), one per base map
  const locatedBaseMapsCount = new Set(
    (mainRels ?? []).map((r) => r.baseMapId ?? "")
  ).size;
  const locatedS =
    locatedBaseMapsCount > 0
      ? `Localisé sur ${locatedBaseMapsCount} plan${
          locatedBaseMapsCount > 1 ? "s" : ""
        }`
      : null;
  // Tasks (hoursBudget feature): the right column shows the rolled-up hours,
  // the ratio and the quantity move to a caption line under the label. A task
  // reads its quantity in its RATIO unit — it has no quantity unit of its own.
  // The color chip only shows for the types carrying a color.
  const type = getBusinessObjectTypeOfListing(listing);
  const hasHoursBudget = Boolean(type.features?.hoursBudget);
  const hasColor = Boolean(type.features?.color);
  const hasLegendStyle = hasColor && Boolean(type.features?.legendStyle);
  const hasQuantities = Boolean(type.features?.quantities);
  // numbering computed from the tree position (feature autoNumbering):
  // column 1 shows displayMeta.number instead of the stored code
  const hasAutoNumbering = Boolean(type.features?.autoNumbering);
  // open / closed points (type feature status): checkbox + struck label
  const hasStatus = !isGroupRow && Boolean(type.features?.status);
  // phases (type feature phaseSelection): the row click selects the phase
  const hasPhaseSelection = Boolean(type.features?.phaseSelection);
  const isClosed = hasStatus && isBusinessObjectClosed(businessObject);
  const closedLabelSx = isClosed
    ? { textDecoration: "line-through", color: "text.disabled" }
    : {};
  const statusS = isClosed ? "Rouvrir" : "Fermer";

  // Left slot = SOLO toggle (template rows pattern): an affordance only when
  // there are annotations to isolate (own + descendants') — or to leave the
  // solo. Action buttons (right of the quantity, always visible): the link
  // button(s) of the picking mode, the documents button when the object links
  // to a resource.
  const canSolo =
    isSolo || soloAnnotations?.length > 0 || mainAnnotations?.length > 0;
  const showDocuments = !isGroupRow && documentRels?.length > 0;
  // « Désactiver le bouton relier » (properties panel): the row hides its
  // « annotation + » — the picking mode stays reachable from the panel.
  const showLinking =
    !isGroupRow &&
    !readOnly &&
    !businessObject.linkingDisabled &&
    type.features?.annotationLinks !== false;
  // Phases: "..." menu on the row (Renommer / Supprimer) — the phase is not
  // the module's active object, so its properties panel is not at hand.
  const showRowMenu = hasPhaseSelection && !readOnly && !isGroupRow;
  const moreS = "Plus d'actions";
  const renameS = "Renommer";
  const hasActions = showDocuments || showLinking || showRowMenu;
  const soloS = isSolo
    ? "Tout afficher"
    : `Afficher uniquement « ${rowLabel} »`;
  const documentsS = !showDocuments
    ? ""
    : documentRels.every(isWholeResourceRel)
      ? documentRels.length === 1
        ? "Voir le document lié"
        : `Voir les ${documentRels.length} documents liés`
      : documentRels.length === 1
        ? "Voir le passage lié dans le document"
        : `Voir les ${documentRels.length} passages liés dans les documents`;
  const drillS = "Voir le contenu";
  const qtyLabel =
    hasQuantities && hasComputedQties
      ? getBusinessObjectQtyLabel(
          hasHoursBudget
            ? getHoursRatioUnit(businessObject)
            : businessObject.unit,
          qties
        )
      : null;
  const groupRows =
    hasQuantities && groupQties && !isTitle
      ? getBusinessObjectGroupQtyRows({
          unit: hasHoursBudget
            ? getHoursRatioUnit(businessObject)
            : businessObject.unit,
          qtiesByGroupKey: groupQties,
          annotationGroups,
        })
      : [];
  const ratioLabel = hasHoursBudget ? formatHoursRatio(businessObject) : null;
  const hoursLabel =
    hasHoursBudget && hoursBudget > 0
      ? formatHours(hoursBudget, { withDays: false })
      : null;
  const pct = (r) => `${Math.round(r * 100)} %`;
  const plannedLabel =
    planningProgress?.plannedRatio != null
      ? `planifié ${pct(planningProgress.plannedRatio)}`
      : null;
  const doneLabel =
    planningProgress?.doneRatio != null
      ? `fait ${pct(planningProgress.doneRatio)}`
      : null;
  const captionLabel = hasHoursBudget
    ? [ratioLabel, qtyLabel, plannedLabel, doneLabel]
        .filter(Boolean)
        .join(" · ")
    : "";
  // Articles: quantity computed from the linked annotations, else the
  // reference quantity (refQty, greyed), else the bare unit (greyed). A
  // unit-less row (a title, typically) shows a greyed dash, so its action
  // buttons replace it on hover like on the other rows.
  const unitText = getBusinessObjectUnitText(businessObject.unit);
  const hasRefQty = Number.isFinite(businessObject.refQty);
  const articleQtyLabel =
    qtyLabel ??
    (hasQuantities
      ? unitText
        ? `${
            hasRefQty
              ? formatBusinessObjectNumber(businessObject.refQty, 1)
              : "–"
          } ${unitText}`
        : "–"
      : null);
  const rightLabel = hasHoursBudget ? hoursLabel : articleQtyLabel;
  const rightLabelMuted = !hasHoursBudget && !qtyLabel;
  // gap between the computed quantity and the reference one (> 5 %)
  const computedQty =
    hasQuantities && !hasHoursBudget && hasComputedQties
      ? getBusinessObjectQtyValue(businessObject.unit, qties)
      : null;
  const qtyGap = getBusinessObjectQtyGap(computedQty, businessObject.refQty);
  // the reference quantity is the object's, not a group's
  const showQtyGap = !isGroupRow && Boolean(qtyGap?.isOver);
  // card rows: the configured texts; the tasks caption follows the
  // secondary text on the same line. Searching / filtering: the path of the
  // row comes first (Krnet _parentPath).
  const primaryLabel = card?.primary || rowLabel;
  const secondaryLine = [pathLabel, card?.secondary, captionLabel]
    .filter(Boolean)
    .join(" · ");

  const titleLevel = Math.min(
    displayMeta?.titleAncestors ?? 0,
    TITLE_BGCOLORS.length - 1
  );
  // "Style par rang" of the listing (listing.rankStyles): the style of the
  // row's rank in the full tree replaces the default title band / white row.
  // A title row stays bold whatever its rank.
  const rankStyle = getRankRowStyle(
    listing?.rankStyles,
    (displayMeta?.titleAncestors ?? 0) + (displayMeta?.objectAncestors ?? 0) + 1
  );
  const rowBgcolor = rankStyle
    ? rankStyle.bgcolor
    : isTitle
      ? TITLE_BGCOLORS[titleLevel]
      : OBJECT_BGCOLOR;
  const labelColor = rankStyle?.color;
  // Listing with codes: the rows stay flat (aligned code and quantity
  // columns), the LABEL alone is indented by the depth relative to the
  // displayed level. Not while searching / filtering (the path is shown).
  const labelIndent =
    showCodes && indent && !pathLabel ? depth * LABEL_INDENT : 0;
  const defaultFontWeight = isTitle ? (titleLevel === 0 ? 700 : 600) : 400;
  const labelFontWeight = rankStyle
    ? rankStyle.bold || isTitle
      ? 700
      : 400
    : defaultFontWeight;

  // handlers

  // Clicking a row makes the object the module's ACTIVE object (popper titled
  // with its name, drawn annotations link to it — LOCATE / LINK interceptor
  // targets) and selects it (its properties show in the right panel when that
  // panel is open — the click does NOT open it). Clicking the active object
  // again deactivates it: the popper falls back to its edit-only mode and the
  // module's default LISTING selection re-poses. The SOLO display is toggled
  // exclusively by the filter icon button (zones drawer pattern).
  // Read-only rows only toggle the selection: the active object drives the
  // drawing popper and the LOCATE / LINK interceptors of the module.
  // Phases: the click selects the phase instead (Ctrl / Cmd / Shift click
  // adds / removes it) — the selected phases are the ones the editors display
  // and the next drawn annotations are assigned to. The phase is never the
  // module's active object: no LINK interceptor on the drawings.
  function handleClick(e) {
    if (hasPhaseSelection && !readOnly) {
      const additive = Boolean(e?.ctrlKey || e?.metaKey || e?.shiftKey);
      // same rule as the reducer: a plain click on the ONLY selected phase
      // clears the selection, an additive one removes the phase
      const deselecting =
        isPhaseSelected && (additive || selectedPhasesCount === 1);
      dispatch(togglePhaseSelection({ id: businessObject.id, additive }));
      if (deselecting) {
        if (isSelected) dispatch(clearSelection());
        return;
      }
      dispatch(
        setSelectedItem({
          id: businessObject.id,
          type: "BUSINESS_OBJECT",
          listingId: businessObject.listingId,
        })
      );
      return;
    }
    if (readOnly) {
      if (isSelected) {
        dispatch(clearSelection());
        return;
      }
      dispatch(
        setSelectedItem({
          id: businessObject.id,
          type: "BUSINESS_OBJECT",
          listingId: businessObject.listingId,
        })
      );
      return;
    }
    if (isActive) {
      dispatch(setActiveBusinessObjectId(null));
      dispatch(clearSelection());
      return;
    }
    dispatch(setActiveBusinessObjectId(businessObject.id));
    dispatch(
      setSelectedItem({
        id: businessObject.id,
        type: "BUSINESS_OBJECT",
        listingId: businessObject.listingId,
      })
    );
  }

  function handleStatusChange(e) {
    updateBusinessObject(businessObject.id, {
      status: e.target.checked
        ? BUSINESS_OBJECT_STATUS.CLOSED
        : BUSINESS_OBJECT_STATUS.OPEN,
    });
  }

  // SoloIconToggle stops the propagation itself (no event forwarded)
  function handleSoloClick() {
    toggleBusinessObjectSolo(businessObject, soloAnnotations, mainAnnotations, {
      groupKey,
      annotationListingKey,
    });
  }

  function handleDrillClick(e) {
    e.stopPropagation();
    onDrill?.(businessObject);
  }

  // Opens the linked document at the highlighted zone; several links: the
  // menu lists them.
  function handleDocumentsClick(e) {
    e.stopPropagation();
    if (!documentRels?.length) return;
    if (documentRels.length === 1) {
      openDocumentLink(businessObject, documentRels[0]);
      return;
    }
    setDocumentsAnchor(e.currentTarget);
  }

  function handleDocumentRelClick(rel) {
    setDocumentsAnchor(null);
    openDocumentLink(businessObject, rel);
  }

  function handleGapClick(e) {
    e.stopPropagation();
    setGapAnchor(gapAnchor ? null : e.currentTarget);
  }

  // render

  // Drill-down button "N ›" (Krnet TreeList drillBtn). Stops the pointer
  // events: neither the row click nor the dnd must fire.
  const drill =
    drillCount != null ? (
      <Box sx={{ ...firstLineSx, ml: 1 }}>
        <Box
          component="button"
          onClick={handleDrillClick}
          onPointerDown={(e) => e.stopPropagation()}
          title={drillS}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.25,
            height: 22,
            minWidth: 22,
            px: 0.5,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1,
            bgcolor: "action.hover",
            color: drillCount > 0 ? "text.primary" : "text.disabled",
            cursor: "pointer",
            "&:hover": { bgcolor: "action.selected" },
          }}
        >
          {drillCount > 0 && (
            <Typography
              variant="caption"
              sx={{ fontWeight: 700, lineHeight: 1 }}
            >
              {drillCount}
            </Typography>
          )}
          <ChevronRight sx={{ fontSize: 16 }} />
        </Box>
      </Box>
    ) : null;

  // Left slot content: the number (listings with codes), else the color chip
  // (colored types, object rows), else a grey annotation glyph. The slot is
  // the SOLO toggle when there is something to isolate. Legend-style types
  // keep their swatch next to the number: two columns shared by every row
  // of the listing — the swatches at the left (an empty cell on a title
  // row), the numbers flush right. A row with a swatch is soloed from its
  // swatch (template rows pattern); a row without one from its number.
  const hasCodeSwatchColumn = showCodes && hasLegendStyle && !card;
  const showCodeSwatch = hasCodeSwatchColumn && !isTitle;
  // same width on every row of the listing: the longest number
  const numberWidth = Math.max(
    hasCodeSwatchColumn ? 0 : NUMBER_MIN_WIDTH,
    Math.ceil(numberChars * NUMBER_CHAR_WIDTH) + 2 * NUMBER_PADDING
  );
  const slotWidth = showCodes
    ? hasCodeSwatchColumn
      ? SWATCH_SLOT_WIDTH + SWATCH_NUMBER_GAP + numberWidth
      : numberWidth
    : 24;
  const numberText = showCodes ? (
    <Typography
      variant="caption"
      sx={{
        // room around the number inside its toggle button
        ...(hasCodeSwatchColumn && { px: `${NUMBER_PADDING}px` }),
        fontFamily: "monospace",
        lineHeight: `${FIRST_LINE_HEIGHT}px`,
        color: labelColor ?? (isTitle ? "text.primary" : "text.secondary"),
        fontWeight: labelFontWeight,
        whiteSpace: "nowrap",
      }}
    >
      {hasAutoNumbering
        ? displayMeta?.number
        : isGroupRow
          ? ""
          : businessObject.code}
    </Typography>
  ) : null;
  const codeSwatch = showCodeSwatch ? (
    <LegendFillSwatch
      color={businessObject.color}
      fillType={businessObject.fillType}
      size={12}
    />
  ) : null;
  const slotContent = showCodes ? (
    numberText
  ) : hasLegendStyle && !isTitle && !card ? (
    <LegendFillSwatch
      color={businessObject.color}
      fillType={businessObject.fillType}
      size={12}
    />
  ) : hasColor && !isTitle && !card ? (
    <Box
      sx={{
        width: 12,
        height: 12,
        minWidth: 12,
        borderRadius: "2px",
        bgcolor: businessObject.color,
      }}
    />
  ) : (
    <Pentagon sx={{ fontSize: 16, color: "text.disabled" }} />
  );

  const soloProps = {
    isSolo,
    isRowHovered: isHovered,
    onToggle: handleSoloClick,
    title: soloS,
    size: FIRST_LINE_HEIGHT,
    className: "business-object-row-solo",
  };
  const slot = hasCodeSwatchColumn ? (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: `${SWATCH_NUMBER_GAP}px`,
        width: slotWidth,
        height: FIRST_LINE_HEIGHT,
        flexShrink: 0,
      }}
    >
      {/* swatch cell: the SOLO toggle of the rows with a color */}
      {codeSwatch && canSolo ? (
        <SoloIconToggle {...soloProps} width={SWATCH_SLOT_WIDTH}>
          {codeSwatch}
        </SoloIconToggle>
      ) : (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: SWATCH_SLOT_WIDTH,
            flexShrink: 0,
          }}
        >
          {codeSwatch}
        </Box>
      )}
      {/* number cell: the SOLO toggle of the rows without color, as wide
          as the column */}
      {!codeSwatch && canSolo ? (
        <SoloIconToggle {...soloProps} width={numberWidth} justify="flex-end">
          {numberText}
        </SoloIconToggle>
      ) : (
        <Box
          sx={{
            display: "flex",
            justifyContent: "flex-end",
            width: numberWidth,
            flexShrink: 0,
          }}
        >
          {numberText}
        </Box>
      )}
    </Box>
  ) : canSolo ? (
    <SoloIconToggle {...soloProps} width={slotWidth}>
      {slotContent}
    </SoloIconToggle>
  ) : (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: slotWidth,
        height: FIRST_LINE_HEIGHT,
        flexShrink: 0,
      }}
    >
      {slotContent}
    </Box>
  );

  // Action buttons at the right of the quantity. Pointer events stopped:
  // neither the row click nor the dnd sensor must fire.
  const actionButtonSx = { p: 0.5 };
  const stopPointerDown = (e) => e.stopPropagation();
  // With a quantity on the row, the actions REPLACE it on hover (like the
  // quantity / tool of a template row in the Dessin popper): the quantity
  // sits flush right and the actions are laid over its slot. They stay shown
  // while the link tool is on (armed, or its menu open) or the row menu is
  // open. Not while the pointer is on the SOLO toggle: the quantity stays
  // readable there. Without quantity the actions are always shown.
  const actionsOverQty = hasActions && Boolean(rightLabel);
  const actions = hasActions ? (
    <Box
      className="business-object-row-actions"
      sx={{
        ...firstLineSx,
        gap: 0.25,
        ...(actionsOverQty
          ? { position: "absolute", top: 0, right: 0, visibility: "hidden" }
          : { ml: 0.5, mr: -0.5 }),
      }}
    >
      {showDocuments && (
        <Tooltip title={documentsS}>
          <IconButton
            size="small"
            onClick={handleDocumentsClick}
            onPointerDown={stopPointerDown}
            sx={{ ...actionButtonSx, color: "panel.textMuted" }}
          >
            <DescriptionOutlined sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      )}
      {/* link tool: the tool picked last + the list of the tools (by
          template, by annotation, brush; inclusion / exclusion) */}
      {showLinking && (
        <ButtonBusinessObjectLinkTool businessObject={businessObject} />
      )}
      {showRowMenu && (
        <Tooltip title={moreS}>
          <IconButton
            size="small"
            onClick={(e) => {
              e.stopPropagation();
              setMenuAnchor(e.currentTarget);
            }}
            onPointerDown={stopPointerDown}
            sx={{ ...actionButtonSx, color: "panel.textMuted" }}
          >
            <MoreHoriz sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  ) : null;

  return (
    <>
      <ListItemButton
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        component="div"
        data-business-object-id={isGroupRow ? undefined : businessObject.id}
        divider
        selected={
          hasPhaseSelection && !readOnly
            ? isPhaseSelected
            : isSelected || (!readOnly && isActive)
        }
        onClick={handleClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        sx={{
          // Listing with codes: flat 3-column rows — the code carries the
          // hierarchy, only the label is indented (labelIndent).
          // DESCENDANTS mode indents by the depth
          // relative to the displayed level; CHILDREN mode is flat.
          pl: showCodes ? 1.5 : indent ? 2 + depth * 2 : 2,
          pr: 1.5,
          alignItems: "flex-start",
          bgcolor: rowBgcolor,
          "&.Mui-selected": {
            bgcolor: (theme) => selectedBusinessObjectBgcolor(theme),
          },
          "&.Mui-selected:hover": {
            bgcolor: (theme) =>
              selectedBusinessObjectBgcolor(theme, { hover: true }),
          },
          ...sortableStyle,
          ...(dropIndicator === "INSIDE" && {
            outline: "2px solid",
            outlineColor: "primary.main",
            outlineOffset: "-2px",
          }),
          ...(dropIndicator === "BEFORE" && {
            boxShadow: (theme) => `inset 0 2px 0 ${theme.palette.primary.main}`,
          }),
          ...(dropIndicator === "AFTER" && {
            boxShadow: (theme) =>
              `inset 0 -2px 0 ${theme.palette.primary.main}`,
          }),
          "&:hover .row-drag-handle": { opacity: 1 },
        }}
      >
        {!readOnly && (
          <DragIndicator
            className="row-drag-handle"
            sx={{
              fontSize: 14,
              color: "text.disabled",
              cursor: "grab",
              opacity: 0,
              // group row: not draggable, the handle only keeps the columns
              // aligned
              ...(isGroupRow && { visibility: "hidden" }),
              transition: "0.2s",
              ml: -1.5,
              mr: 0.5,
              mt: `${(FIRST_LINE_HEIGHT - 14) / 2}px`,
              flexShrink: 0,
            }}
          />
        )}
        {/* col 1: number / color chip / glyph slot — the SOLO toggle */}
        <Box sx={{ ...firstLineSx, mr: 1 }}>{slot}</Box>

        {/* card avatar: photo thumbnail, else initial on a colored disc */}
        {card && (
          <Avatar
            src={card.avatarUrl ?? undefined}
            sx={{
              width: 28,
              height: 28,
              mr: 1,
              fontSize: 13,
              fontWeight: 700,
              bgcolor: card.color,
              color: "common.white",
              flexShrink: 0,
            }}
          >
            {card.initial}
          </Avatar>
        )}

        {/* status checkbox: types with a status, object rows only. Stops the
            pointer events: neither the row click nor the dnd must fire. */}
        {hasStatus && !isTitle && (
          <Checkbox
            size="small"
            checked={isClosed}
            disabled={readOnly}
            onChange={handleStatusChange}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            title={statusS}
            sx={{ p: 0, mr: 0.75, height: FIRST_LINE_HEIGHT }}
          />
        )}

        {/* col 2: label (+ secondary text / ratio · quantity caption) */}
        {secondaryLine ? (
          <Box sx={{ flex: 1, minWidth: 0, pl: labelIndent }}>
            <Typography
              variant="body2"
              sx={{
                ...labelSx,
                color: labelColor,
                fontWeight: labelFontWeight,
                overflowWrap: "anywhere",
                ...closedLabelSx,
              }}
            >
              {primaryLabel}
            </Typography>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{
                display: "block",
                lineHeight: 1.2,
                overflowWrap: "anywhere",
              }}
            >
              {secondaryLine}
            </Typography>
          </Box>
        ) : (
          <Typography
            variant="body2"
            sx={{
              ...labelSx,
              flex: 1,
              minWidth: 0,
              pl: labelIndent,
              color: labelColor,
              fontWeight: labelFontWeight,
              overflowWrap: "anywhere",
              ...closedLabelSx,
            }}
          >
            {primaryLabel}
          </Typography>
        )}

        {/* state badge: primary Krnet state model of the listing */}
        {stateBadge && (
          <Box sx={{ ...firstLineSx, ml: 0.5 }}>
            <ChipBusinessObjectState state={stateBadge} />
          </Box>
        )}

        {/* located indicator: main annotation(s) on the plans */}
        {locatedS && (
          <Tooltip title={locatedS}>
            <Place
              sx={{
                fontSize: 14,
                color: "primary.main",
                ml: 0.5,
                mt: `${(FIRST_LINE_HEIGHT - 14) / 2}px`,
                flexShrink: 0,
              }}
            />
          </Tooltip>
        )}

        {!showCodes && linkedCount > 0 && (
          <Box sx={{ ...firstLineSx, ml: 0.5 }}>
            <Chip
              label={linkedCount}
              size="small"
              sx={{ height: 16, fontSize: "0.65rem" }}
            />
          </Box>
        )}

        {/* quantity gap warning: computed vs reference quantity */}
        {showQtyGap && (
          <Box sx={{ ...firstLineSx, ml: 0.5 }}>
            <IconButton
              size="small"
              onClick={handleGapClick}
              onPointerDown={(e) => e.stopPropagation()}
              title="Écart avec la quantité de référence"
              sx={{ p: 0.25, color: "warning.main" }}
            >
              <WarningAmber sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        )}

        {/* col 3: quantity + unit (tasks: rolled-up hours), flush right —
            the measurements typography of ToolbarEditAnnotation
            (AnnotationMeasurements: caption, monospace, 500, warning.main),
            greyed when it is not computed from linked annotations. The
            action buttons replace it on hover (they follow the label on a
            row without quantity). */}
        {rightLabel && (
          <Box
            sx={{
              position: "relative",
              display: "flex",
              justifyContent: "flex-end",
              ml: 1,
              flexShrink: 0,
              ...(actionsOverQty && {
                // room for the actions laid over the quantity
                minWidth:
                  (showDocuments ? 26 : 0) +
                  (showLinking ? 44 : 0) +
                  (showRowMenu ? 26 : 0),
                [`.MuiListItemButton-root:hover:not(:has(.business-object-row-solo:hover)) &, &:has(.business-object-link-tool.is-on)${
                  menuAnchor ? ", &" : ""
                }`]: {
                  "& .business-object-row-qty": { visibility: "hidden" },
                  "& .business-object-row-actions": { visibility: "visible" },
                },
              }),
            }}
          >
            <Typography
              className="business-object-row-qty"
              variant="caption"
              noWrap
              sx={{
                fontFamily: "monospace",
                fontWeight: 500,
                lineHeight: `${FIRST_LINE_HEIGHT}px`,
                color: rightLabelMuted ? "text.disabled" : "warning.main",
              }}
            >
              {rightLabel}
            </Typography>
            {actionsOverQty && actions}
          </Box>
        )}
        {!actionsOverQty && actions}
        {drill}
      </ListItemButton>
      {/* "Décomposer par groupe": the quantity of each annotation group,
          italic light grey rows aligned on the label / quantity columns */}
      {groupRows.map((row) => (
        <Box
          key={row.key || "none"}
          sx={{
            display: "flex",
            alignItems: "center",
            pl: showCodes ? 1.5 : indent ? 2 + depth * 2 : 2,
            pr: 1.5,
            minHeight: 22,
            borderBottom: "1px solid",
            borderColor: "divider",
            bgcolor: OBJECT_BGCOLOR,
            fontStyle: "italic",
            color: "text.disabled",
          }}
        >
          <Box sx={{ width: slotWidth, mr: 1, flexShrink: 0 }} />
          <Typography
            variant="caption"
            color="inherit"
            noWrap
            sx={{ flex: 1, minWidth: 0, pl: labelIndent + LABEL_INDENT }}
          >
            {row.name}
          </Typography>
          <Typography
            variant="caption"
            color="inherit"
            noWrap
            sx={{ ml: 1, flexShrink: 0, fontFamily: "monospace" }}
          >
            {row.label}
          </Typography>
        </Box>
      ))}
      {/* "Décomposer par groupe" on a title: one section per annotation
          group — the group's name, then the rows under the title with their
          quantity in that group */}
      {(groupSections ?? []).map((section) => (
        <Box
          key={section.key || "none"}
          sx={{
            pl: showCodes ? 1.5 : indent ? 2 + depth * 2 : 2,
            pr: 1.5,
            py: 0.25,
            borderBottom: "1px solid",
            borderColor: "divider",
            bgcolor: OBJECT_BGCOLOR,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", minHeight: 22 }}>
            <Box sx={{ width: slotWidth, mr: 1, flexShrink: 0 }} />
            <Typography
              variant="caption"
              color="text.secondary"
              noWrap
              sx={{
                flex: 1,
                minWidth: 0,
                pl: labelIndent + LABEL_INDENT,
                fontWeight: 600,
                fontStyle: section.isNoGroup ? "italic" : "normal",
              }}
            >
              {section.name}
            </Typography>
          </Box>
          {section.rows.map((row) => (
            <Box
              key={row.id}
              sx={{
                display: "flex",
                alignItems: "center",
                minHeight: 20,
                fontStyle: "italic",
                color: "text.disabled",
              }}
            >
              <Box sx={{ width: slotWidth, mr: 1, flexShrink: 0 }} />
              <Typography
                variant="caption"
                color="inherit"
                noWrap
                sx={{
                  flex: 1,
                  minWidth: 0,
                  pl: labelIndent + (2 + row.depth) * LABEL_INDENT,
                }}
              >
                {row.label}
              </Typography>
              <Typography
                variant="caption"
                color="inherit"
                noWrap
                sx={{ ml: 1, flexShrink: 0, fontFamily: "monospace" }}
              >
                {row.qtyLabel}
              </Typography>
            </Box>
          ))}
        </Box>
      ))}
      {showRowMenu && (
        <MenuActionsBusinessObject
          anchorEl={menuAnchor}
          businessObject={businessObject}
          listing={listing}
          editLabel={renameS}
          onClose={() => setMenuAnchor(null)}
        />
      )}

      {gapAnchor && showQtyGap && (
        <PopperBusinessObjectQtyGap
          anchorEl={gapAnchor}
          businessObject={businessObject}
          computedQty={computedQty}
          gap={qtyGap}
          linkedAnnotations={linkedAnnotations}
          paintedParts={paintedParts}
          onClose={() => setGapAnchor(null)}
        />
      )}

      {documentsAnchor && (
        <Menu
          anchorEl={documentsAnchor}
          open
          onClose={() => setDocumentsAnchor(null)}
        >
          {documentRels?.map((rel) => (
            <MenuItem
              key={rel.id}
              onClick={() => handleDocumentRelClick(rel)}
              sx={{ maxWidth: 360 }}
            >
              <ListItemText
                primary={rel.text ? `« ${rel.text} »` : rel.resourceName}
                secondary={
                  isWholeResourceRel(rel)
                    ? (rel.resourceName ?? "")
                    : `${rel.resourceName ?? ""} · p. ${rel.pageNumber}`
                }
                slotProps={{
                  primary: { variant: "body2", noWrap: true },
                  secondary: { variant: "caption", noWrap: true },
                }}
              />
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  );
}
