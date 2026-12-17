import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useDispatch, useSelector } from "react-redux";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { generateKeyBetween } from "fractional-indexing";

import {
  toggleBaseMapVisibleIn3d,
  toggleBaseMapClippingIn3d,
  setBaseMapClipBoxShownIn3d,
  toggleScene3dHiddenIn3d,
  setBaseMapAnnotationsModeIn3d,
} from "Features/threedEditor/threedEditorSlice";
import { setSelectedBaseMapsListingId } from "Features/mapEditor/mapEditorSlice";
import {
  setBaseMapHiddenVectorLayerNames,
  toggleBaseMapVectorsHidden,
} from "Features/baseMaps/baseMapsSlice";
import {
  toggleBaseMapVisibleIn2d,
  toggleBaseMapAnnotationsIn2d,
} from "Features/viewers/viewersSlice";
import {
  setBaseMapsGridSelectedBaseMapId,
  toggleBaseMapsGridImageHidden,
  toggleBaseMapsGridAnnotationsHidden,
} from "Features/baseMapsGrid/baseMapsGridSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";
import {
  setCreatingInListingId,
  setDetailBaseMapId,
  setDisplayedBaseMapListingId,
} from "Features/baseMapEditor/baseMapEditorSlice";
import { setLeftPanelDocked } from "Features/leftPanel/leftPanelSlice";
import {
  setAutoBaseMapVisibility,
  setShowSectionLines,
  selectShowSectionLines,
} from "Features/popperMapListings/popperMapListingsSlice";

import {
  Box,
  Divider,
  IconButton,
  InputBase,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";

import Check from "@mui/icons-material/Check";
import Close from "@mui/icons-material/Close";

import DialogMergeBaseMapAsVersion from "Features/baseMapEditor/components/DialogMergeBaseMapAsVersion";
import DialogDuplicateBaseMap from "Features/baseMaps/components/DialogDuplicateBaseMap";
import { canMergeBaseMaps } from "Features/baseMaps/services/mergeBaseMapAsVersionsService";
import {
  DROP_POSITIONS,
  getDropPosition,
  getInsertBeforeId,
  getReorderHoverId,
  noShiftStrategy,
} from "Features/baseMaps/utils/baseMapDropPosition";

import RowBaseMapInList from "./RowBaseMapInList";
import PopoverBaseMapVersions from "./PopoverBaseMapVersions";
import IconButtonMoreActionsBaseMap from "Features/baseMapEditor/components/IconButtonMoreActionsBaseMap";
import IconButtonMoreActionsBaseMapListing from "Features/baseMapEditor/components/IconButtonMoreActionsBaseMapListing";
import DialogCreateBaseMapVersion from "Features/baseMapEditor/components/DialogCreateBaseMapVersion";
import RowPanelOptionCheckbox from "Features/layout/components/RowPanelOptionCheckbox";
import RowPanelOptionVisibility from "Features/layout/components/RowPanelOptionVisibility";

import useHasOffsetZones from "Features/offsetZones/hooks/useHasOffsetZones";

import db from "App/db/db";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import useHideOtherBaseMaps from "../hooks/useHideOtherBaseMaps";
import createBaseMapVersionFromSource from "../services/createBaseMapVersionFromSource";
import useBaseMaps from "../hooks/useBaseMaps";
import useProjectBaseMapListings from "../hooks/useProjectBaseMapListings";
import useMainBaseMapVisibilityToggles from "../hooks/useMainBaseMapVisibilityToggles";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useSelectMainBaseMap from "Features/threedEditor/hooks/useSelectMainBaseMap";
import useAnnotationsCountByBaseMapId from "Features/annotations/hooks/useAnnotationsCountByBaseMapId";
import useUpdateEntity from "Features/entities/hooks/useUpdateEntity";
import useMoveBaseMapToListing from "../hooks/useMoveBaseMapToListing";
import reorderBaseMapInListing from "../utils/reorderBaseMapInListing";
import ensureBaseMapSortIndexes from "../utils/ensureBaseMapSortIndexes";
import areBaseMapsParallel from "../js/areBaseMapsParallel";
import canOverlayBaseMapIn2d from "../js/canOverlayBaseMapIn2d";
import canTraceBaseMapIn2d from "Features/baseMapTraces/utils/canTraceBaseMapIn2d";
import { selectBaseMapsGridScopeOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridPinned";
import { selectBaseMapsGridBaseMapsModuleOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridBaseMapsModule";
import { ANNOTATIONS_DISPLAY_MODE } from "Features/threedEditor/constants/annotationsDisplayModeIn3d";
import { getScene3dDisplay3d } from "Features/scene3d/constants/scene3dConstants";
import getVectorImportDisplay from "Features/vectorImport/utils/getVectorImportDisplay";
import { getBaseMapVectorImport } from "Features/vectorImport/utils/vectorImportSource";
import getHiddenVectorLayerNames from "Features/vectorImport/utils/getHiddenVectorLayerNames";
import activateBaseMapVersion from "../utils/activateBaseMapVersion";

// ---------------------------------------------------------------------------
// SectionBaseMapsList — "Fonds de plan" side of the popper / PanelDrawing /
// PanelViewer: the scope's base maps grouped by listing, one row each with
// the name, the "3D" scan button, the annotations badge and the image eye.
// Row click selects the base map as main (same as the top bar selector).
// The left handle drags a row to reorder the base maps INSIDE its listing
// (fractional sortIndex, same order as the BaseMaps module tree).
//
// Controls per row (replaces the removed TopBaseMapChipsThreed band):
// - main base map: eye + badge drive the DISPLAYED editor's state through
//   useMainBaseMapVisibilityToggles (2D `viewers.hide*InViewer`, 3D
//   `threedEditor.hideMain*In3d`);
// - other base maps, 3D displayed: eye = visibleBaseMapIdsIn3d, badge =
//   annotationsModeByBaseMapIdIn3d (NONE ⇄ NORMAL);
// - other base maps, 2D displayed: only the base maps PARALLEL to the main
//   one are listed (the levels of a building, not its sections); eye =
//   viewers.visibleBaseMapIdsIn2d, badge = viewers.annotationsBaseMapIdsIn2d
//   — the image / annotations overlaid, greyed, on the main base map (see
//   Features/baseMapOverlays). An uncalibrated base map (no meterByPx)
//   cannot be placed: no eye, plain count.
// - Dessin module, 2D displayed: every base map is listed too (the
//   non-parallel ones without eye, plain count — a click selects them).
// - BaseMaps module, 2D displayed: every base map is listed (the module's
//   editing surface); the main row has no eye (the image is edited there),
//   the PARALLEL rows get the 2D overlay eye / badge — the overlays and
//   their move / rotate work in the module's editor like in Dessin.
// - "3D" button (scan base maps only): hiddenScene3dBaseMapIdsIn3d, a 3D
//   state toggled from either editor.
// - SCOPE module (pinned base maps grid): the rows are the SHEETS of the
//   table (baseMapsGrid.scopeSheets — the base maps concerned by the content
//   filter; every base map while the scope has no annotation at all, see
//   useScopeGridSheets), no main base map: a click selects the sheet (table
//   highlight + BASE_MAP item of the properties panel); the eye and the
//   badge toggle the image / annotations of THAT sheet
//   (baseMapsGrid.hidden*BaseMapIds, the same states under both editors —
//   the 3D eyes / modes are not involved).
//   `countByBaseMapIdOverride`: counts narrowed like the legend (the popper
//   passes them).
// - `hideAutoVisibility`: no "Visibilité auto" row at the bottom;
//   `forceAutoVisibility`: selecting a base map always hides the others
//   (image + annotations), whatever the option; `disableDrag`: no row
//   reorder (no drag handle) — the Dessin popper's base maps section uses
//   the three.
// - BaseMaps module (`editable`): the list is also the module's editing
//   surface, same actions as the expanded left panel (BaseMapTreeItem) —
//   every folder is listed (empty ones included) under a header carrying a
//   "+" (new base map in the folder, fullscreen creation section) and the
//   folder "…" menu (rename / add / delete); each row carries the base map
//   "…" menu (properties / rename / new version / orientation / delete).
//   Renames are inline (one at a time, folders and base maps alike). A row
//   can also be dragged to ANOTHER folder (onto one of its rows = inserted
//   before it, onto its header = appended; useMoveBaseMapToListing, same
//   cascade as the left panel tree) — the other surfaces reorder only.
// ---------------------------------------------------------------------------

// Collision detection of the single DndContext: pointer position first
// (accurate over rows and headers), rect intersection as a fallback.
// Id of the « Blocs » section (blocks base maps, Features/blocks).
const BLOCKS_GROUP_ID = "__BLOCKS__";

function listCollisionDetection(args) {
  const within = pointerWithin(args);
  if (within.length > 0) return within;
  return rectIntersection(args);
}

const GROUP_DROPPABLE_PREFIX = "group:";

export default function SectionBaseMapsList({
  countByBaseMapIdOverride,
  hideAutoVisibility = false,
  forceAutoVisibility = false,
  disableDrag = false,
  // Optional band rendered at the top of the list (empty list included):
  // `renderHeader(baseMapsCount)`, the count being the base maps listed.
  renderHeader,
}) {
  const dispatch = useDispatch();

  // strings

  const emptyS = "Aucun fond de plan";
  const othersS = "Autres";
  const blocksS = "Blocs";
  const versionS = "Version";
  const scansHiddenGloballyS =
    "3D masquée par le sélecteur Scan 3D de la barre du bas";
  const newBaseMapS = "Nouveau fond de plan";
  const autoVisibilityS = "Visibilité auto";
  const autoVisibilityTooltipS =
    "Au changement de fond de plan : masque l'image et les annotations des autres fonds de plan.";

  const sectionLinesS = "Traits de coupe";
  const offsetZonesS = "zones décalées";
  const verticalPlanesS = "plans verticaux";
  const sectionLinesTooltipS =
    "Affiche / masque sur les fonds de plan : les traits de coupe (2D et 3D)";
  const offsetZonesTooltipS = "les contours des zones décalées (2D et 3D)";
  const verticalPlanesTooltipS =
    "les lignes des plans verticaux vus de dessus (2D)";

  // data

  const showSectionLines = useSelector(selectShowSectionLines);
  const autoBaseMapVisibility = useSelector(
    (s) => s.popperMapListings.autoBaseMapVisibility
  );
  const hideOtherBaseMaps = useHideOtherBaseMaps();
  // Fonds de plan and SCOPE modules: the blocks base maps (Features/blocks)
  // are listed too, under their own « Blocs » section.
  const includeBlocksBaseMaps = useSelector(
    (s) =>
      s.viewers.selectedViewerKey === "BASE_MAPS" ||
      s.viewers.selectedViewerKey === "SCOPE"
  );
  // Everywhere else the list follows the blocks context: on a blocks base
  // map, the blocks base maps alone (« Blocs » section); on a regular one,
  // none of them.
  const { value: baseMaps = [] } = useBaseMaps(
    includeBlocksBaseMaps
      ? { includeBlocksBaseMaps: true }
      : { filterByBlocksContext: true }
  );
  const listings = useProjectBaseMapListings() ?? [];
  const mainBaseMap = useMainBaseMap();
  const selectMainBaseMap = useSelectMainBaseMap();
  const updateEntity = useUpdateEntity();
  const moveBaseMapToListing = useMoveBaseMapToListing();
  const annotationsCountByBaseMapId = useAnnotationsCountByBaseMapId({
    allFamilies: includeBlocksBaseMaps,
  });
  // Host-narrowed counts (SCOPE legend, Dessin popper section) replace the
  // whole count: a base map missing from the override has 0 there, it must
  // not fall back to the unfiltered count.
  const getCount = (baseMapId) =>
    countByBaseMapIdOverride
      ? (countByBaseMapIdOverride[baseMapId] ?? 0)
      : (annotationsCountByBaseMapId[baseMapId] ?? 0);
  const {
    isThreedDisplayed,
    imageOn: mainImageOn,
    annotationsOn: mainAnnotationsOn,
    toggleImage: toggleMainImage,
    toggleAnnotations: toggleMainAnnotations,
  } = useMainBaseMapVisibilityToggles();

  const visibleIds = useSelector((s) => s.threedEditor.visibleBaseMapIdsIn3d);
  const clippingIds = useSelector((s) => s.threedEditor.clippingBaseMapIdsIn3d);
  const clipBoxIds = useSelector((s) => s.threedEditor.clipBoxBaseMapIdsIn3d);
  const hiddenScanIds = useSelector(
    (s) => s.threedEditor.hiddenScene3dBaseMapIdsIn3d
  );
  const hiddenVectorsBaseMapIds = useSelector(
    (s) => s.baseMaps.hiddenVectorsBaseMapIds
  );
  const hiddenVectorLayerNamesById = useSelector(
    (s) => s.baseMaps.hiddenVectorLayerNamesById
  );
  // Bottom bar « Scan 3D » selector: an explicit « Masqué » (with the
  // « Zmap » off) hides every scan whatever the chips, which are then
  // frozen (off, not editable).
  const scansHiddenGlobally = useSelector(
    (s) =>
      s.viewers.baseMapsScanMode === "NONE" && !s.viewers.baseMapsZMapVisible
  );
  const annotationsModeByBaseMapId = useSelector(
    (s) => s.threedEditor.annotationsModeByBaseMapIdIn3d
  );
  const visibleIdsIn2d = useSelector((s) => s.viewers.visibleBaseMapIdsIn2d);
  const annotationsIdsIn2d = useSelector(
    (s) => s.viewers.annotationsBaseMapIdsIn2d
  );
  const viewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const showAnnotationsInBaseMaps = useSelector(
    (s) => s.baseMapEditor.showAnnotations
  );
  const hideEmpty = useSelector(
    (s) => s.popperMapListings.hideEmptyBaseMapsInList
  );
  // SCOPE module with its grid displayed (see the header comment); with the
  // grid left, the rows get their regular semantics back.
  const pinned = useSelector(selectBaseMapsGridScopeOpen);
  // Fonds de plan module with its grid displayed: the highlighted row and
  // the row click follow the sheet selected on the table (the main base map
  // does not change while the table is displayed).
  const gridSelectsRows = useSelector(selectBaseMapsGridBaseMapsModuleOpen);
  const scopeSheetIds = useSelector(
    (s) => s.baseMapsGrid.scopeSheets.baseMapIds
  );
  const gridSelectedBaseMapId = useSelector(
    (s) => s.baseMapsGrid.selectedBaseMapId
  );
  const gridHiddenImageIds = useSelector(
    (s) => s.baseMapsGrid.hiddenImageBaseMapIds
  );
  const gridHiddenAnnotationsIds = useSelector(
    (s) => s.baseMapsGrid.hiddenAnnotationsBaseMapIds
  );

  // state

  const [versionsAnchorEl, setVersionsAnchorEl] = useState(null);
  // inline rename (a folder or a base map id) + "Nouvelle version" dialog
  const [editingItemId, setEditingItemId] = useState(null);
  const [tempTitle, setTempTitle] = useState("");
  const [createVersionForBaseMap, setCreateVersionForBaseMap] = useState(null);
  const [duplicateForBaseMap, setDuplicateForBaseMap] = useState(null);
  // dnd: the dragged base map (DragOverlay) + the hovered FOREIGN folder
  const [activeDragBaseMap, setActiveDragBaseMap] = useState(null);
  const [overListingId, setOverListingId] = useState(null);
  // editable list: the hovered row + where in it (BEFORE / INSIDE / AFTER),
  // and the pending "base map dropped ON another one" confirmation
  const [dropTarget, setDropTarget] = useState(null);
  const [mergeRequest, setMergeRequest] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // helpers

  const isViewerModule = viewerKey === "THREED";
  const hasSectionLinesOption =
    viewerKey === "BASE_MAPS" || viewerKey === "MAP";
  // The switch also drives the offset zones, named only when some exist.
  const hasOffsetZones = useHasOffsetZones({ skip: !hasSectionLinesOption });
  // BaseMaps module: the image is edited in its 2D editor (no eye there,
  // same as the top bar — the 3D editor keeps the eyes), and the drawing
  // annotations are loaded only with the panel switch.
  const isBaseMapsModule = viewerKey === "BASE_MAPS";
  // BaseMaps module: editing affordances (see the header comment).
  const editable = isBaseMapsModule && !pinned;
  const showMainImageEye = !isBaseMapsModule || isThreedDisplayed;
  const hideAnnotationsBadge = isBaseMapsModule && !showAnnotationsInBaseMaps;
  // 2D editors: the other base maps can be overlaid on the main one — only
  // the ones parallel to it. The BaseMaps module (its editing surface) and
  // the Dessin module list EVERY base map and offer the overlay eye on the
  // parallel ones only;
  // the other 2D editors list the parallel ones alone — plus, on a
  // HORIZONTAL main base map, the VERTICAL ones: their eye shows their trace
  // (red line, LayerBaseMapTraces2d) instead of their image.
  const overlaysIn2d = !isThreedDisplayed;
  const listParallelOnly =
    overlaysIn2d && !isBaseMapsModule && viewerKey !== "MAP";
  // The switch also drives the traces of the VERTICAL base maps (red lines
  // on a HORIZONTAL main one), named only when some can be drawn.
  const hasVerticalTraces = useMemo(
    () =>
      hasSectionLinesOption &&
      overlaysIn2d &&
      baseMaps.some((bm) => canTraceBaseMapIn2d(bm, mainBaseMap)),
    [hasSectionLinesOption, overlaysIn2d, baseMaps, mainBaseMap]
  );
  const sectionLinesParts = [
    [sectionLinesS, sectionLinesTooltipS],
    hasOffsetZones && [offsetZonesS, offsetZonesTooltipS],
    hasVerticalTraces && [verticalPlanesS, verticalPlanesTooltipS],
  ].filter(Boolean);
  const sectionLinesLabel = sectionLinesParts.map((p) => p[0]).join(", ");
  const sectionLinesTooltip = `${sectionLinesParts.map((p) => p[1]).join(", ")}.`;

  // The folders hidden in the scope are already out (useBaseMaps). The
  // "hide empty" list option (properties panel) drops the annotation-less
  // base maps, unless they are shown in 3D (image or annotations) or
  // overlaid in 2D.
  const groups = useMemo(() => {
    // pinned grid: the sheets of the table, nothing else
    const sheetIdSet = pinned ? new Set(scopeSheetIds) : null;
    const enabled = baseMaps.filter((bm) =>
      sheetIdSet
        ? sheetIdSet.has(bm.id)
        : (!listParallelOnly ||
            !mainBaseMap ||
            bm.id === mainBaseMap.id ||
            areBaseMapsParallel(bm, mainBaseMap) ||
            canTraceBaseMapIn2d(bm, mainBaseMap)) &&
          (!hideEmpty ||
            bm.id === mainBaseMap?.id ||
            getCount(bm.id) > 0 ||
            (overlaysIn2d
              ? visibleIdsIn2d.includes(bm.id) ||
                annotationsIdsIn2d.includes(bm.id)
              : visibleIds.includes(bm.id) ||
                Boolean(annotationsModeByBaseMapId?.[bm.id])))
    );
    const byListing = new Map();
    const blocksBaseMaps = [];
    for (const bm of enabled) {
      // blocks base maps: their own section, whatever their folder
      if (bm.isBlocksBaseMap) {
        blocksBaseMaps.push(bm);
        continue;
      }
      const key = bm.listingId ?? "__none__";
      if (!byListing.has(key)) byListing.set(key, []);
      byListing.get(key).push(bm);
    }
    const ordered = [];
    for (const listing of listings) {
      // editable list: every folder, the empty ones included (a folder just
      // created must be reachable to get its first base map)
      if (byListing.has(listing.id) || editable) {
        ordered.push({
          id: listing.id,
          name: listing.name,
          listing,
          baseMaps: byListing.get(listing.id) ?? [],
        });
        byListing.delete(listing.id);
      }
    }
    for (const [key, bms] of byListing) {
      // leftover group (no / unknown listing): not sortable
      ordered.push({ id: key, name: othersS, listing: null, baseMaps: bms });
    }
    // « Blocs » section: last, not sortable (no folder behind it)
    if (blocksBaseMaps.length > 0) {
      ordered.push({
        id: BLOCKS_GROUP_ID,
        name: blocksS,
        listing: null,
        baseMaps: blocksBaseMaps,
      });
    }
    return ordered;
  }, [
    baseMaps,
    listings,
    mainBaseMap,
    othersS,
    blocksS,
    hideEmpty,
    annotationsCountByBaseMapId,
    visibleIds,
    annotationsModeByBaseMapId,
    overlaysIn2d,
    listParallelOnly,
    visibleIdsIn2d,
    annotationsIdsIn2d,
    pinned,
    scopeSheetIds,
    editable,
  ]);

  const mainVersions = mainBaseMap?.versions ?? [];
  const activeVersion =
    mainVersions.find((v) => v.isActive) || mainVersions[0] || null;

  function getRowProps(map) {
    if (pinned) return getPinnedRowProps(map);
    const isMain = map.id === mainBaseMap?.id;
    // Overlay on the main base map (2D): both scales are needed to place it,
    // and the base map must be parallel to the main one (already the case in
    // the editors listing the parallel ones alone).
    const canOverlayIn2d =
      overlaysIn2d && canOverlayBaseMapIn2d(map, mainBaseMap);
    // VERTICAL base map on a HORIZONTAL main one: the eye shows its trace.
    const canTraceIn2d =
      overlaysIn2d && !isMain && canTraceBaseMapIn2d(map, mainBaseMap);

    const imageEye = isMain
      ? showMainImageEye
        ? { on: mainImageOn, onToggle: toggleMainImage }
        : null
      : isThreedDisplayed
        ? {
            on: visibleIds.includes(map.id),
            onToggle: () => dispatch(toggleBaseMapVisibleIn3d(map.id)),
          }
        : canOverlayIn2d || canTraceIn2d
          ? {
              on: visibleIdsIn2d.includes(map.id),
              onToggle: () => {
                // a trace switched on is shown: the global eye follows
                if (
                  canTraceIn2d &&
                  !showSectionLines &&
                  !visibleIdsIn2d.includes(map.id)
                ) {
                  dispatch(setShowSectionLines(true));
                }
                dispatch(toggleBaseMapVisibleIn2d(map.id));
              },
            }
          : null;

    const count = getCount(map.id);
    const annotationsMode =
      annotationsModeByBaseMapId?.[map.id] ?? ANNOTATIONS_DISPLAY_MODE.NONE;
    const otherAnnotationsOn =
      annotationsMode !== ANNOTATIONS_DISPLAY_MODE.NONE;
    const annotationsBadge = hideAnnotationsBadge
      ? null
      : isMain
        ? { count, on: mainAnnotationsOn, onToggle: toggleMainAnnotations }
        : isThreedDisplayed
          ? {
              count,
              on: otherAnnotationsOn,
              onToggle: () =>
                dispatch(
                  setBaseMapAnnotationsModeIn3d({
                    baseMapId: map.id,
                    mode: otherAnnotationsOn
                      ? ANNOTATIONS_DISPLAY_MODE.NONE
                      : ANNOTATIONS_DISPLAY_MODE.NORMAL,
                  })
                ),
            }
          : // parallel base map: its annotations overlaid on the main
            // one; section (VERTICAL) base map: their plan footprints
            // (useSectionFootprintAnnotations)
            canOverlayIn2d || canTraceIn2d
            ? {
                count,
                on: annotationsIdsIn2d.includes(map.id),
                onToggle: () => dispatch(toggleBaseMapAnnotationsIn2d(map.id)),
              }
            : { count, on: false, onToggle: null };

    const scanButton = getScanButton(map);
    const vectorButton = getVectorButton(map);

    // Scissors: cut the 3D scene by the base map — only for the base maps
    // whose « Plan de coupe » is enabled in their properties panel (which
    // also holds the depths). The button is the cut itself, on / off.
    const clipButton =
      isThreedDisplayed && !map.isPhoto && map.clipping3d?.enabled
        ? {
            on: clippingIds.includes(map.id),
            onToggle: () => dispatch(toggleBaseMapClippingIn3d(map.id)),
          }
        : null;

    // Clip box toggle, next to the scissors while the cut is on: shows /
    // hides the box of the cut and its drag handles (same state as the
    // « Afficher la boîte de coupe » switch of the panel).
    const clipBoxButton = clipButton?.on
      ? {
          on: clipBoxIds.includes(map.id),
          onToggle: () =>
            dispatch(
              setBaseMapClipBoxShownIn3d({
                baseMapId: map.id,
                shown: !clipBoxIds.includes(map.id),
              })
            ),
        }
      : null;

    // The Viewer module has no version selector in the top bar.
    const versionChip =
      isMain && isViewerModule && mainVersions.length > 1
        ? {
            label: activeVersion?.label || versionS,
            onOpen: (e) => setVersionsAnchorEl(e.currentTarget),
          }
        : null;

    return {
      isMain: gridSelectsRows ? map.id === gridSelectedBaseMapId : isMain,
      imageEye,
      annotationsBadge,
      scanButton,
      vectorButton,
      clipButton,
      clipBoxButton,
      versionChip,
    };
  }

  // « 3D » chip of the base maps carrying a 3D model: « Scène 3D » mesh
  // (disabled unless displayed as a mesh) or local point cloud (shown with
  // the bottom bar « Scan 3D » mode).
  function getScanButton(map) {
    if (!map.scene3d && !map.localScan) return null;
    if (scansHiddenGlobally) {
      return {
        on: false,
        disabled: true,
        disabledTooltip: scansHiddenGloballyS,
        onToggle: null,
      };
    }
    return {
      on: !hiddenScanIds.includes(map.id),
      disabled: Boolean(map.scene3d) && getScene3dDisplay3d(map) !== "MESH",
      onToggle: () => dispatch(toggleScene3dHiddenIn3d(map.id)),
    };
  }

  // Vectors button of the base maps imported from a vector file (DXF, SVG):
  // shows / hides the imported vectors, drawn over the image of the base
  // map. Imports made before the vectors belonged to the base map keep them
  // in a listing: the button flips their active version instead (blank
  // sheet + annotations / rasterized image).
  function getVectorButton(map) {
    if (!getBaseMapVectorImport(map)) return null;
    const legacyDisplay = getVectorImportDisplay(map);
    if (legacyDisplay) {
      return {
        on: legacyDisplay.vectorsShown,
        onToggle: () =>
          activateBaseMapVersion(
            map.id,
            legacyDisplay.toggleVersionId,
            dispatch
          ),
      };
    }
    // legacy import that lost one of its two versions: nothing to flip
    if (getBaseMapVectorImport(map).listingId) return null;
    // Layers of the source file (no application layer): shown / hidden
    // from the menu next to the button.
    const hiddenNames = getHiddenVectorLayerNames(
      map,
      hiddenVectorLayerNamesById
    );
    const setHiddenNames = (names) =>
      dispatch(setBaseMapHiddenVectorLayerNames({ baseMapId: map.id, names }));
    const layers = (getBaseMapVectorImport(map).layers ?? []).map((layer) => ({
      name: layer.name,
      count: layer.count,
      on: !hiddenNames.includes(layer.name),
    }));
    return {
      on: !hiddenVectorsBaseMapIds.includes(map.id),
      onToggle: () => dispatch(toggleBaseMapVectorsHidden(map.id)),
      layers,
      onToggleLayer: (name) =>
        setHiddenNames(
          hiddenNames.includes(name)
            ? hiddenNames.filter((n) => n !== name)
            : [...hiddenNames, name]
        ),
      onSetAllLayers: (on) =>
        setHiddenNames(on ? [] : layers.map((layer) => layer.name)),
    };
  }

  // Pinned grid rows (see the header comment).
  function getPinnedRowProps(map) {
    const imageEye = {
      on: !gridHiddenImageIds.includes(map.id),
      onToggle: () => dispatch(toggleBaseMapsGridImageHidden(map.id)),
    };
    const annotationsBadge = {
      count: getCount(map.id),
      on: !gridHiddenAnnotationsIds.includes(map.id),
      onToggle: () => dispatch(toggleBaseMapsGridAnnotationsHidden(map.id)),
    };
    const scanButton = getScanButton(map);
    const vectorButton = getVectorButton(map);
    return {
      // highlighted row = the sheet selected on the table
      isMain: map.id === gridSelectedBaseMapId,
      imageEye,
      annotationsBadge,
      scanButton,
      vectorButton,
      versionChip: null,
    };
  }

  // handlers

  // handlers - dnd (one context for every folder)

  // The drop target: { listingId, overBaseMapId } — a row (insert before
  // it) or a folder header (append), null otherwise.
  function getDropTarget(over) {
    const data = over?.data?.current;
    if (!data) return null;
    if (data.type === "baseMap")
      return { listingId: data.listingId, overBaseMapId: over.id };
    if (data.type === "group")
      return { listingId: data.listingId, overBaseMapId: null };
    return null;
  }

  function handleDragStart({ active }) {
    setActiveDragBaseMap(baseMaps.find((bm) => bm.id === active.id) ?? null);
  }

  // Editable list: where the dragged base map would land on the hovered
  // row — INSIDE (it becomes a version of that base map) only on a base map
  // that can receive it. null on a header / on itself.
  function getRowDropTarget(event) {
    const { active, over } = event;
    if (!editable || !over || over.id === active.id) return null;
    if (over.data.current?.type !== "baseMap") return null;
    const source = baseMaps.find((bm) => bm.id === active.id);
    const target = baseMaps.find((bm) => bm.id === over.id);
    if (!source || !target) return null;
    const allowInside = canMergeBaseMaps(source, target);
    return {
      id: over.id,
      position: getDropPosition(event, { allowInside }),
    };
  }

  function handleDragOver(event) {
    const { active, over } = event;
    const target = getDropTarget(over);
    const sourceListingId = active.data.current?.listingId;
    setOverListingId(
      editable && target && target.listingId !== sourceListingId
        ? target.listingId
        : null
    );
    const next = getRowDropTarget(event);
    setDropTarget((prev) =>
      prev?.id === next?.id && prev?.position === next?.position ? prev : next
    );
  }

  function handleDragCancel() {
    setActiveDragBaseMap(null);
    setOverListingId(null);
    setDropTarget(null);
  }

  // Reorder inside the listing, or move to another one (editable list). The
  // new sortIndex is computed against EVERY base map of the target listing,
  // not the (possibly filtered) displayed rows.
  async function handleDragEnd(event) {
    const { active, over } = event;
    setActiveDragBaseMap(null);
    setOverListingId(null);
    setDropTarget(null);
    const rowDrop = getRowDropTarget(event);
    if (rowDrop) {
      await handleRowDrop(active, rowDrop);
      return;
    }
    const target = getDropTarget(over);
    if (!target || active.id === target.overBaseMapId) return;
    const sourceListingId = active.data.current?.listingId;
    const baseMap = baseMaps.find((bm) => bm.id === active.id);
    const targetListing = listings.find((l) => l.id === target.listingId);
    if (!baseMap || !targetListing) return;
    const targetGroup = baseMaps.filter(
      (bm) => bm.listingId === targetListing.id && !bm.isBlocksBaseMap
    );
    try {
      if (targetListing.id === sourceListingId) {
        if (!target.overBaseMapId) return; // dropped on its own header
        await reorderBaseMapInListing({
          baseMap,
          overBaseMapId: target.overBaseMapId,
          group: targetGroup,
          listing: targetListing,
          updateEntity,
        });
        return;
      }
      if (!editable) return;
      await moveBaseMapAcrossListings(
        baseMap,
        sourceListingId,
        targetListing,
        targetGroup,
        target.overBaseMapId
      );
    } catch (e) {
      console.error("[SectionBaseMapsList] DnD error:", e);
    }
  }

  // Editable list, drop on a base map row. INSIDE: the dragged base map
  // becomes a version of that base map (confirmed in a dialog). BEFORE /
  // AFTER: reorder, or move to the folder of that row.
  async function handleRowDrop(active, rowDrop) {
    const baseMap = baseMaps.find((bm) => bm.id === active.id);
    const overBaseMap = baseMaps.find((bm) => bm.id === rowDrop.id);
    if (!baseMap || !overBaseMap) return;
    if (rowDrop.position === DROP_POSITIONS.INSIDE) {
      setMergeRequest({
        sourceBaseMapId: baseMap.id,
        targetBaseMapId: overBaseMap.id,
      });
      return;
    }
    const sourceListingId = active.data.current?.listingId;
    const targetListing = listings.find((l) => l.id === overBaseMap.listingId);
    if (!targetListing) return;
    const targetGroup = baseMaps.filter(
      (bm) => bm.listingId === targetListing.id && !bm.isBlocksBaseMap
    );
    const ids = targetGroup.map((bm) => bm.id);
    const beforeId = getInsertBeforeId({
      ids,
      draggedId: baseMap.id,
      overId: overBaseMap.id,
      position: rowDrop.position,
    });
    try {
      if (targetListing.id === sourceListingId) {
        const hoverId = getReorderHoverId({
          ids,
          draggedId: baseMap.id,
          beforeId,
        });
        if (!hoverId) return;
        await reorderBaseMapInListing({
          baseMap,
          overBaseMapId: hoverId,
          group: targetGroup,
          listing: targetListing,
          updateEntity,
        });
        return;
      }
      await moveBaseMapAcrossListings(
        baseMap,
        sourceListingId,
        targetListing,
        targetGroup,
        beforeId
      );
    } catch (e) {
      console.error("[SectionBaseMapsList] DnD error:", e);
    }
  }

  // Same as BaseMapTree.moveBaseMapAcrossListings.
  async function moveBaseMapAcrossListings(
    baseMap,
    sourceListingId,
    targetListing,
    targetGroup,
    overBaseMapId
  ) {
    const sortIndices = await ensureBaseMapSortIndexes(
      targetGroup,
      targetListing,
      updateEntity
    );
    let newSortIndex;
    if (overBaseMapId) {
      const overIdx = targetGroup.findIndex((bm) => bm.id === overBaseMapId);
      newSortIndex = generateKeyBetween(
        overIdx > 0 ? sortIndices[overIdx - 1] : null,
        sortIndices[overIdx] ?? null
      );
    } else {
      newSortIndex = generateKeyBetween(
        sortIndices.length > 0 ? sortIndices[sortIndices.length - 1] : null,
        null
      );
    }
    await moveBaseMapToListing({
      baseMapId: baseMap.id,
      sourceListingId,
      targetListingId: targetListing.id,
      newSortIndex,
    });
    // The main base map followed: keep the listing selection in sync.
    if (baseMap.id === mainBaseMap?.id) {
      dispatch(setSelectedBaseMapsListingId(targetListing.id));
      dispatch(setDisplayedBaseMapListingId(targetListing.id));
    }
  }

  function handleSelect(map) {
    if (pinned || gridSelectsRows) {
      // the sheet on the table + the item of the properties panel — never
      // the main base map (the anchor of the 3D table)
      dispatch(setBaseMapsGridSelectedBaseMapId(map.id));
      dispatch(
        setSelectedItem({
          id: map.id,
          type: "BASE_MAP",
          listingId: map.listingId,
        })
      );
      return;
    }
    selectMainBaseMap(map.id);
    // "Visibilité auto": the selected base map shown fully, every other
    // one hidden (image + annotations) in the displayed editor.
    if (forceAutoVisibility || autoBaseMapVisibility) hideOtherBaseMaps();
    // Keep the listing selection in sync: baseMap creation & url params
    // still read selectedBaseMapsListingId.
    if (map.listingId) dispatch(setSelectedBaseMapsListingId(map.listingId));
  }

  // handlers - BaseMaps module editing (same flows as BaseMapTreeItem)

  // "+" of a folder: the fullscreen creation section (LayerCreateBaseMap)
  // targets selectedBaseMapsListingId first, hence the extra dispatch.
  function handleAddBaseMap(listing) {
    dispatch(setDisplayedBaseMapListingId(listing.id));
    dispatch(setSelectedBaseMapsListingId(listing.id));
    dispatch(setCreatingInListingId(listing.id));
  }

  // "Propriétés du fond de plan": the detail view (versions / Position 3D)
  // lives in the left panel only — dock it on that view.
  function handleOpenProperties(map) {
    handleSelect(map);
    dispatch(setDetailBaseMapId(map.id));
    dispatch(setLeftPanelDocked(true));
  }

  function handleStartRename(item) {
    setEditingItemId(item.id);
    setTempTitle(item.name ?? "");
  }

  function handleCancelRename() {
    setEditingItemId(null);
  }

  async function handleConfirmRenameListing(listing) {
    await db.listings.update(listing.id, { name: tempTitle });
    setEditingItemId(null);
  }

  async function handleConfirmRenameBaseMap(map, listing) {
    if (map.isBlocksBaseMap) {
      // Direct write: a blocks base map may have no folder, and updateEntity
      // would then fall back to the SELECTED listing (wrong table).
      await db.baseMaps.update(map.id, { name: tempTitle });
      dispatch(triggerEntitiesTableUpdate("baseMaps"));
    } else {
      // `baseMaps` table forced: a folder with no `table` would write nowhere.
      await updateEntity(
        map.id,
        { name: tempTitle },
        { listing: { ...listing, table: "baseMaps" } }
      );
    }
    setEditingItemId(null);
  }

  async function handleCreateVersionFromDialog({ label, sourceVersion }) {
    await createBaseMapVersionFromSource({
      targetBaseMap: createVersionForBaseMap,
      label,
      sourceVersion,
    });
    setCreateVersionForBaseMap(null);
  }

  function getRenamingProps(item, onConfirm) {
    if (!editable || editingItemId !== item.id) return null;
    return {
      value: tempTitle,
      onChange: setTempTitle,
      onConfirm,
      onCancel: handleCancelRename,
    };
  }

  // render

  const header = renderHeader
    ? renderHeader(groups.reduce((n, g) => n + (g.baseMaps?.length ?? 0), 0))
    : null;

  if (groups.length === 0) {
    return (
      <>
        {header}
        <Typography
          variant="caption"
          sx={{
            display: "block",
            px: 2,
            py: 1.5,
            color: "panel.textMuted",
            fontStyle: "italic",
          }}
        >
          {emptyS}
        </Typography>
      </>
    );
  }

  function renderGroupHeader(group) {
    const listing = group.listing;
    const folderActions = Boolean(editable && listing);
    return (
      <GroupHeader
        group={group}
        droppable={folderActions}
        isDropTarget={Boolean(listing) && overListingId === listing.id}
        showActions={folderActions}
        renaming={
          folderActions && editingItemId === listing.id
            ? {
                value: tempTitle,
                onChange: setTempTitle,
                onConfirm: () => handleConfirmRenameListing(listing),
                onCancel: handleCancelRename,
              }
            : null
        }
        newBaseMapS={newBaseMapS}
        onAddBaseMap={() => handleAddBaseMap(listing)}
        onRename={() => handleStartRename(listing)}
      />
    );
  }

  return (
    <Box>
      {header}
      <DndContext
        sensors={sensors}
        collisionDetection={listCollisionDetection}
        onDragStart={handleDragStart}
        onDragMove={handleDragOver}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {groups.map((group) => (
          <Box key={group.id}>
            {(groups.length > 1 || editable) && renderGroupHeader(group)}
            {editable && group.baseMaps.length === 0 && (
              <Typography
                variant="caption"
                sx={{
                  display: "block",
                  px: 2,
                  py: 0.75,
                  color: "panel.textMuted",
                  fontStyle: "italic",
                  borderBottom: "1px solid",
                  borderColor: "panel.border",
                }}
              >
                {emptyS}
              </Typography>
            )}
            <SortableContext
              items={group.baseMaps.map((map) => map.id)}
              // Editable list: the rows stay still, a row is a drop target
              // of its own (BEFORE / INSIDE / AFTER indicators).
              strategy={
                editable ? noShiftStrategy : verticalListSortingStrategy
              }
            >
              {group.baseMaps.map((map) => (
                <RowBaseMapInList
                  key={map.id}
                  id={map.id}
                  listingId={group.id}
                  name={map.name}
                  canDrag={!disableDrag && Boolean(group.listing)}
                  dropIndicator={
                    dropTarget?.id === map.id ? dropTarget.position : null
                  }
                  onSelect={() => handleSelect(map)}
                  renaming={getRenamingProps(map, () =>
                    handleConfirmRenameBaseMap(map, group.listing)
                  )}
                  actions={
                    editable ? (
                      <IconButtonMoreActionsBaseMap
                        baseMap={map}
                        onOpenProperties={() => handleOpenProperties(map)}
                        onRename={() => handleStartRename(map)}
                        onAddVersion={() => setCreateVersionForBaseMap(map)}
                        onDuplicate={() => setDuplicateForBaseMap(map)}
                        sx={{ color: "panel.textLight", p: 0.25 }}
                      />
                    ) : null
                  }
                  {...getRowProps(map)}
                />
              ))}
            </SortableContext>
          </Box>
        ))}
        {/* Portal to body: the popper's CSS transform would offset the
            overlay's fixed positioning away from the pointer. */}
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {activeDragBaseMap && (
              <Paper
                elevation={4}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  px: 1.5,
                  py: 0.75,
                }}
              >
                <Typography variant="body2">
                  {activeDragBaseMap.name}
                </Typography>
              </Paper>
            )}
          </DragOverlay>,
          document.body
        )}
      </DndContext>
      {/* "Visibilité auto" — not with the pinned grid (the rows are sheets,
          a click never changes the main base map there), nor when the host
          carries the option in its own menu. */}
      {!pinned && !hideAutoVisibility && (
        <>
          <Divider />
          <RowPanelOptionCheckbox
            label={autoVisibilityS}
            tooltip={autoVisibilityTooltipS}
            checked={autoBaseMapVisibility}
            onChange={(checked) => dispatch(setAutoBaseMapVisibility(checked))}
          />
        </>
      )}
      {/* "Traits de coupe" eye — the section marks, the offset zones and the
          traces of the vertical base maps exist in the Fonds de plan and
          Dessin modules only. */}
      {hasSectionLinesOption && (
        <>
          <Divider />
          <RowPanelOptionVisibility
            label={sectionLinesLabel}
            tooltip={sectionLinesTooltip}
            visible={showSectionLines}
            onChange={(visible) => dispatch(setShowSectionLines(visible))}
          />
        </>
      )}
      {isViewerModule && (
        <PopoverBaseMapVersions
          baseMap={mainBaseMap}
          anchorEl={versionsAnchorEl}
          onClose={() => setVersionsAnchorEl(null)}
        />
      )}
      {mergeRequest && (
        <DialogMergeBaseMapAsVersion
          open
          sourceBaseMapId={mergeRequest.sourceBaseMapId}
          targetBaseMapId={mergeRequest.targetBaseMapId}
          onClose={() => setMergeRequest(null)}
        />
      )}
      {createVersionForBaseMap && (
        <DialogCreateBaseMapVersion
          open={Boolean(createVersionForBaseMap)}
          onClose={() => setCreateVersionForBaseMap(null)}
          onConfirm={handleCreateVersionFromDialog}
        />
      )}
      {duplicateForBaseMap && (
        <DialogDuplicateBaseMap
          baseMap={duplicateForBaseMap}
          onClose={() => setDuplicateForBaseMap(null)}
        />
      )}
    </Box>
  );
}

// Folder header of the list: name (uppercase caption), and in the editable
// list the "+" / "…" actions, the inline rename, and a DROP TARGET for a
// base map dragged from another folder (appended at its end).
function GroupHeader({
  group,
  droppable,
  isDropTarget,
  showActions,
  renaming, // null | { value, onChange, onConfirm, onCancel }
  newBaseMapS,
  onAddBaseMap,
  onRename,
}) {
  const listing = group.listing;

  // dnd

  const { setNodeRef } = useDroppable({
    id: `${GROUP_DROPPABLE_PREFIX}${group.id}`,
    data: { type: "group", listingId: group.id },
    disabled: !droppable,
  });

  // render

  return (
    <Box
      ref={setNodeRef}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        pl: 1,
        pr: 0.5,
        py: renaming ? 0.25 : showActions ? 0.125 : 0.5,
        bgcolor: isDropTarget ? "action.focus" : "panel.sectionBg",
        borderBottom: "1px solid",
        borderColor: "panel.border",
        ...(isDropTarget && {
          outline: "1px dashed",
          outlineColor: "primary.main",
          outlineOffset: -1,
        }),
      }}
    >
      {renaming ? (
        <>
          <InputBase
            value={renaming.value}
            onChange={(e) => renaming.onChange(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") renaming.onConfirm();
              else if (e.key === "Escape") renaming.onCancel();
            }}
            autoFocus
            sx={{ fontSize: "0.875rem", flex: 1, minWidth: 0 }}
          />
          <IconButton
            size="small"
            onClick={renaming.onConfirm}
            sx={{ color: "success.main", p: 0.25 }}
          >
            <Check sx={{ fontSize: 16 }} />
          </IconButton>
          <IconButton
            size="small"
            onClick={renaming.onCancel}
            sx={{ color: "error.main", p: 0.25 }}
          >
            <Close sx={{ fontSize: 16 }} />
          </IconButton>
        </>
      ) : (
        <>
          <Typography
            variant="caption"
            noWrap
            sx={{
              display: "block",
              flex: 1,
              minWidth: 0,
              color: "panel.textMuted",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              fontSize: "11px",
            }}
          >
            {group.name}
          </Typography>
          {showActions && (
            <>
              <Tooltip title={newBaseMapS} disableInteractive>
                <IconButton
                  size="small"
                  onClick={onAddBaseMap}
                  sx={{ color: "panel.textLight", p: 0.25 }}
                >
                  <AddIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
              <IconButtonMoreActionsBaseMapListing
                listing={listing}
                onRename={onRename}
                onAddBaseMap={onAddBaseMap}
                size="small"
                sx={{ color: "panel.textLight", p: 0.25, fontSize: 16 }}
              />
            </>
          )}
        </>
      )}
    </Box>
  );
}
