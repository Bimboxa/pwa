import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setActiveLayerId } from "../layersSlice";
import { setLayersPanelExpanded } from "Features/popperMapListings/popperMapListingsSlice";
import { isLegacyStyleRevolutionHelper } from "Features/annotations/constants/drawingShapeConfig";

import { DndContext, closestCenter } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import { Box, Typography, IconButton, List, Tooltip } from "@mui/material";
import LayersIcon from "@mui/icons-material/Layers";
import Add from "@mui/icons-material/Add";
import BugReportIcon from "@mui/icons-material/BugReport";
import ExpandLess from "@mui/icons-material/ExpandLess";
import ExpandMore from "@mui/icons-material/ExpandMore";

import db from "App/db/db";
import useLayers from "../hooks/useLayers";
import useCreateLayer from "../hooks/useCreateLayer";
import useDndSensors from "App/hooks/useDndSensors";
import useMoveLayer from "../hooks/useMoveLayer";
import LayerRow from "./LayerRow";
import DialogCreateLayer from "./DialogCreateLayer";
import stringifyAnnotationData from "Features/annotations/utils/stringifyAnnotationData";

export default function SectionLayers({ baseMapId }) {
  const dispatch = useDispatch();
  const createLayer = useCreateLayer();
  const moveLayer = useMoveLayer();

  // strings

  const expandS = "Déplier les calques";
  const collapseS = "Replier les calques";

  // data

  // "Calques" header chevron: the layers list is collapsible, like the
  // listings panel under the "Listes d'annotations" header. In redux so it
  // survives the popper remount between the 2D and 3D editors.
  const expanded = useSelector((s) => s.popperMapListings.layersPanelExpanded);

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const layers = useLayers({
    filterByBaseMapId: baseMapId,
    filterByScopeId: selectedScopeId,
  });
  const activeLayerId = useSelector((s) => s.layers.activeLayerId);
  const annotationsUpdatedAt = useSelector(
    (s) => s.annotations.annotationsUpdatedAt
  );
  // SectionLayers is only rendered in the MAP viewer (see PopperMapListings),
  // so the per-layer counts must mirror MainMapEditorV3 / useAnnotationsV2 in
  // that viewer: exclude hidden listings, keep the scope filter. Layer visibility (hiddenLayerIds) is intentionally NOT
  // applied — each row shows the size of its own layer regardless of toggle.
  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);

  // annotations grouped per layer (aligned with what the map actually draws).
  // The raw db rows are kept (not only counts) so the debug button can copy
  // them to the clipboard.
  const annotationsByLayerId = useLiveQuery(async () => {
    if (!baseMapId) return {};

    // Pre-template revolution helpers bypass the listing/scope visibility
    // filters, exactly like in useAnnotationsV2. Template-linked ones count
    // like normal listing annotations.
    const isRevolutionHelper = (a) => isLegacyStyleRevolutionHelper(a);

    const annotations = await db.annotations
      .where("baseMapId")
      .equals(baseMapId)
      .toArray();
    // Section marks belong to the Fonds de plan module, never to a layer.
    let filtered = annotations.filter(
      (a) => !a.deletedAt && a.type !== "BASE_MAP_LINK" && !a.isOffsetZone
    );

    // Resolve the listings referenced by these annotations to know which
    // belong to the current scope.
    const listingIds = [
      ...new Set(filtered.map((a) => a.listingId).filter(Boolean)),
    ];
    const listings = listingIds.length
      ? await db.listings.where("id").anyOf(listingIds).toArray()
      : [];
    const listingsMap = new Map(listings.map((l) => [l.id, l]));

    // exclude hidden listings (mirrors excludeListingsIds: hiddenListingsIds)
    if (hiddenListingsIds?.length) {
      filtered = filtered.filter(
        (a) => isRevolutionHelper(a) || !hiddenListingsIds.includes(a.listingId)
      );
    }

    // scope filter: only count annotations whose listing belongs to the scope
    if (selectedScopeId) {
      filtered = filtered.filter(
        (a) =>
          isRevolutionHelper(a) ||
          (a.listingId &&
            listingsMap.get(a.listingId)?.scopeId === selectedScopeId)
      );
    }

    const byLayerId = { __no_layer__: [] };
    filtered.forEach((a) => {
      const key = a.layerId || "__no_layer__";
      if (!byLayerId[key]) byLayerId[key] = [];
      byLayerId[key].push(a);
    });
    return byLayerId;
  }, [baseMapId, annotationsUpdatedAt, selectedScopeId, hiddenListingsIds]);

  const countByLayerId = useMemo(() => {
    if (!annotationsByLayerId) return null;
    return Object.fromEntries(
      Object.entries(annotationsByLayerId).map(([k, v]) => [k, v.length])
    );
  }, [annotationsByLayerId]);

  // DnD sensors

  const sensors = useDndSensors();

  // data (visibility)

  const hiddenLayerIds = useSelector((s) => s.layers.hiddenLayerIds);
  const showAnnotationsWithoutLayer = useSelector(
    (s) => s.layers.showAnnotationsWithoutLayer
  );

  // effects - clear active layer when switching baseMap

  useEffect(() => {
    if (
      activeLayerId &&
      layers &&
      !layers.find((l) => l.id === activeLayerId)
    ) {
      dispatch(setActiveLayerId(null));
    }
  }, [layers, activeLayerId]);

  // effects - ensure active layer is always visible

  useEffect(() => {
    if (!layers) return;

    const isActiveHidden = activeLayerId
      ? hiddenLayerIds.includes(activeLayerId)
      : !showAnnotationsWithoutLayer;

    if (!isActiveHidden) return;

    // pick the first visible layer, or fall back to "Calque 0" if visible
    const firstVisibleLayer = layers.find(
      (l) => !hiddenLayerIds.includes(l.id)
    );
    if (firstVisibleLayer) {
      dispatch(setActiveLayerId(firstVisibleLayer.id));
    } else if (showAnnotationsWithoutLayer) {
      dispatch(setActiveLayerId(null));
    }
  }, [layers, activeLayerId, hiddenLayerIds, showAnnotationsWithoutLayer]);

  // helpers

  const sortableIds = useMemo(() => layers?.map((l) => l.id) ?? [], [layers]);

  // state

  const [openCreateDialog, setOpenCreateDialog] = useState(false);

  // handlers

  const handleToggleExpanded = () => {
    dispatch(setLayersPanelExpanded(!expanded));
  };

  const handleCreate = async ({ name, annotationIdsToDuplicate }) => {
    if (!baseMapId) return;
    await createLayer({ baseMapId, name, annotationIdsToDuplicate });
    setOpenCreateDialog(false);
  };

  const handleCopyDebugData = () => {
    const data = stringifyAnnotationData({
      baseMapId,
      selectedScopeId,
      hiddenListingsIds,
      hiddenLayerIds,
      showAnnotationsWithoutLayer,
      countByLayerId,
      annotationsByLayerId,
    });
    navigator.clipboard.writeText(data);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !layers?.length) return;

    const oldIndex = layers.findIndex((l) => l.id === active.id);
    const newIndex = layers.findIndex((l) => l.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    let prev, next;
    if (oldIndex < newIndex) {
      prev = layers[newIndex]?.orderIndex ?? null;
      next =
        newIndex + 1 < layers.length ? layers[newIndex + 1]?.orderIndex : null;
    } else {
      prev = newIndex > 0 ? layers[newIndex - 1]?.orderIndex : null;
      next = layers[newIndex]?.orderIndex ?? null;
    }

    moveLayer(active.id, prev, next);
  };

  // render

  if (!baseMapId) return null;

  return (
    <Box>
      {/* Section header: click = expand / collapse the layers list */}
      <Box
        onClick={handleToggleExpanded}
        sx={{
          px: 1,
          py: 0.5,
          bgcolor: "panel.sectionBg",
          borderBottom: "1px solid",
          borderColor: "panel.border",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          cursor: "pointer",
          userSelect: "none",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <LayersIcon sx={{ fontSize: 14, color: "panel.textMuted" }} />
          <Typography
            variant="caption"
            sx={{
              color: "panel.textMuted",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              fontSize: "11px",
            }}
          >
            Calques
          </Typography>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <Tooltip title="Copy layers annotations data">
            <IconButton
              size="small"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleCopyDebugData();
              }}
              sx={{
                p: 0.25,
                flexShrink: 0,
                color: "text.disabled",
                opacity: 0.4,
                "&:hover": { opacity: 1, bgcolor: "action.hover" },
              }}
            >
              <BugReportIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title="Nouveau calque" arrow>
            <IconButton
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                setOpenCreateDialog(true);
              }}
              sx={{ p: 0.25, color: "panel.textMuted" }}
            >
              <Add sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={expanded ? collapseS : expandS} arrow>
            <IconButton
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleExpanded();
              }}
              sx={{ p: 0.25, color: "panel.textMuted" }}
            >
              {expanded ? (
                <ExpandLess sx={{ fontSize: 16 }} />
              ) : (
                <ExpandMore sx={{ fontSize: 16 }} />
              )}
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Layers list — hidden while the section is collapsed */}
      {expanded && (
        <List dense disablePadding>
          {/* Sortable layers */}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={sortableIds}
              strategy={verticalListSortingStrategy}
            >
              {layers?.map((layer) => (
                <LayerRow
                  key={layer.id}
                  layer={layer}
                  count={countByLayerId?.[layer.id] ?? 0}
                />
              ))}
            </SortableContext>
          </DndContext>

          {/* "Calque 0" row — below layers */}
          <LayerRow isNoLayerRow count={countByLayerId?.__no_layer__ ?? 0} />
        </List>
      )}

      {openCreateDialog && (
        <DialogCreateLayer
          open={openCreateDialog}
          onClose={() => setOpenCreateDialog(false)}
          onConfirm={handleCreate}
          baseMapId={baseMapId}
        />
      )}
    </Box>
  );
}
