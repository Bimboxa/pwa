import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setScaleFigureSectionViewVisible } from "../scaleFigureSlice";

import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";

import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import RefreshIcon from "@mui/icons-material/Refresh";
import StraightenIcon from "@mui/icons-material/Straighten";

import PanelResizeHandle from "Features/layout/components/PanelResizeHandle";
import ScaleFigureSectionViewer from "./ScaleFigureSectionViewer";

import usePanelDrag from "Features/layout/hooks/usePanelDrag";
import usePanelResize from "Features/layout/hooks/usePanelResize";
import useVerticalBaseMapsByListing from "Features/baseMapLinks/hooks/useVerticalBaseMapsByListing";
import useScaleFigure from "../hooks/useScaleFigure";
import { useScaleFigureDraftPosition } from "../services/scaleFigureDraftStore";

import worldToBaseMapNormalized from "Features/baseMaps/js/worldToBaseMapNormalized";
import canTraceBaseMapIn2d from "Features/baseMapTraces/utils/canTraceBaseMapIn2d";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";
import getNearestVerticalBaseMap from "../utils/getNearestVerticalBaseMap";
import {
  getScaleFigureSectionViewLayout,
  setScaleFigureSectionViewLayout,
} from "../services/scaleFigureLocalStorage";

const DEFAULT_WIDTH = 420;
const DEFAULT_HEIGHT = 320;
// Top right, left of the trace preview (PopperBaseMapTracePreview, 420 wide
// at right: 16) so that both can be shown side by side.
const TOP = 60;
const RIGHT = 448;

const stop = (e) => e.stopPropagation();

// « Vue en coupe » of the scale figure, 2D editor: a floating panel —
// draggable by its header, resizable — showing the VERTICAL base map
// (section / elevation) the figure stands the closest to, as the figure sees
// it: mirrored when it stands behind the plane.
// Shown while the figure is on and `scaleFigure.sectionViewVisible` is set
// (switch in the menu of the « Personnage » command, cross of the header).
// The view is FROZEN: moving the figure changes neither the base map shown
// nor its side — only the mark of the figure follows it, live during the
// drag of the avatar. « Rafraîchir » looks for the nearest base map again and
// fits the image.
// Its place and size are remembered (device): switching the figure off and
// on again brings the popper back where it was left.
// Header: « Cote » (temporary two-click dimension, see the viewer),
// « Rafraîchir », close.
export default function PopperScaleFigureSectionView({ baseMap, viewerKey }) {
  // data

  const { enabled } = useScaleFigure();
  const visible = useSelector((s) => s.scaleFigure.sectionViewVisible);
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const captureFramingActive = useSelector(selectCaptureFramingActive);

  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";

  // render

  if (!enabled || !visible || !shouldShow || captureFramingActive) return null;
  if (!baseMap || baseMap.isPhoto) return null;

  return <PopperContent hostBaseMap={baseMap} />;
}

function PopperContent({ hostBaseMap }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Vue en coupe";
  const mirroredS = "vue de dos";
  const measureS = "Prendre une cote";
  const refreshS = "Rafraîchir la vue";
  const closeS = "Masquer la vue en coupe";
  const emptyS = "Aucun plan de coupe à proximité";

  // data

  const { position } = useScaleFigure();
  const draftPosition = useScaleFigureDraftPosition();
  const axesOrigin = useSelector((s) => s.threedEditor.axesSettings?.origin);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const { baseMaps: verticalBaseMaps } = useVerticalBaseMapsByListing();

  // state

  const paperRef = useRef(null);
  const [initialLayout] = useState(getScaleFigureSectionViewLayout);
  const {
    position: dragPosition,
    isDragging,
    handleMouseDown,
    reset: resetPosition,
  } = usePanelDrag({ initialPosition: initialLayout.position });
  const {
    size,
    handleResizeMouseDown,
    reset: resetSize,
  } = usePanelResize({
    paperRef,
    anchor: "right",
    minHeight: 160,
    initialSize: initialLayout.size,
  });

  // Remember the place and the size (fixed sizes only).
  useEffect(() => {
    setScaleFigureSectionViewLayout({ position: dragPosition, size });
  }, [dragPosition, size]);

  // A restored place may be off screen (smaller window): back to the default.
  useEffect(() => {
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const margin = 60;
    const reachable =
      rect.right > margin &&
      rect.left < window.innerWidth - margin &&
      rect.top >= 0 &&
      rect.top < window.innerHeight - margin;
    if (!reachable) resetPosition();
  }, [resetPosition]);

  // Frozen view: { baseMapId, mirrored } | null.
  const [view, setView] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [measuring, setMeasuring] = useState(false);

  // helpers

  const candidates = useMemo(
    () =>
      (verticalBaseMaps ?? []).filter((bm) =>
        canTraceBaseMapIn2d(bm, hostBaseMap)
      ),
    [verticalBaseMaps, hostBaseMap]
  );
  const candidatesKey = candidates.map((bm) => bm.id).join("|");

  const computeRef = useRef(null);
  computeRef.current = () => {
    const hit = getNearestVerticalBaseMap(
      position ?? axesOrigin ?? [0, 0, 0],
      candidates
    );
    return hit ? { baseMapId: hit.baseMap.id, mirrored: hit.mirrored } : null;
  };

  // Computed when the popper opens, when the candidates change (first load,
  // base map added / removed) and with the scope / displayed base map — NOT
  // when the figure moves.
  const hostBaseMapId = hostBaseMap.id;
  useEffect(() => {
    setView(computeRef.current());
  }, [scopeId, hostBaseMapId, candidatesKey]);

  const viewBaseMap = view
    ? (candidates.find((bm) => bm.id === view.baseMapId) ?? null)
    : null;

  // Mark of the figure on the image: live (the avatar being dragged first).
  const livePosition = draftPosition ?? position ?? axesOrigin;
  const figureNorm = useMemo(() => {
    if (!viewBaseMap || !livePosition) return null;
    const [x, y, z] = livePosition;
    return worldToBaseMapNormalized({ x, y, z }, viewBaseMap);
  }, [viewBaseMap, livePosition]);

  // handlers

  function handleRefresh() {
    setView(computeRef.current());
    setRefreshKey((k) => k + 1);
  }

  function handleClose() {
    dispatch(setScaleFigureSectionViewVisible(false));
  }

  // render

  return (
    <Paper
      ref={paperRef}
      elevation={4}
      data-capture-hide
      sx={{
        position: "absolute",
        top: TOP,
        right: RIGHT,
        zIndex: 10,
        width: size?.width ?? DEFAULT_WIDTH,
        height: size && size.height !== "auto" ? size.height : DEFAULT_HEIGHT,
        maxWidth: "calc(100% - 32px)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        borderRadius: 3,
        border: "1px solid",
        borderColor: "panel.border",
        pointerEvents: "auto",
        transform: `translate(${dragPosition.x}px, ${dragPosition.y}px)`,
        transition: isDragging.current ? "none" : "transform 0.1s ease-out",
      }}
    >
      {/* Draggable header */}
      <Box
        onMouseDown={handleMouseDown}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          pl: 0.25,
          pr: 0.5,
          py: 0.25,
          bgcolor: "panel.headerBg",
          borderBottom: "1px solid",
          borderColor: "panel.border",
          cursor: "grab",
          "&:active": { cursor: "grabbing" },
          userSelect: "none",
        }}
      >
        <DragIndicatorIcon fontSize="small" sx={{ color: "panel.textLight" }} />
        <Typography
          variant="body2"
          noWrap
          sx={{ fontWeight: 600, color: "panel.textPrimary", flex: 1 }}
        >
          {viewBaseMap?.name ?? titleS}
          {viewBaseMap && view.mirrored && (
            <Typography
              component="span"
              variant="caption"
              sx={{ ml: 1, color: "panel.textLight" }}
            >
              {mirroredS}
            </Typography>
          )}
        </Typography>
        <Tooltip title={measureS} arrow>
          <span>
            <IconButton
              size="small"
              color={measuring ? "primary" : "default"}
              disabled={!viewBaseMap}
              onMouseDown={stop}
              onClick={() => setMeasuring((m) => !m)}
            >
              <StraightenIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={refreshS} arrow>
          <IconButton size="small" onMouseDown={stop} onClick={handleRefresh}>
            <RefreshIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
        <Tooltip title={closeS} arrow>
          <IconButton size="small" onMouseDown={stop} onClick={handleClose}>
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      </Box>

      {viewBaseMap ? (
        <ScaleFigureSectionViewer
          key={`${view.baseMapId}:${refreshKey}`}
          baseMapId={view.baseMapId}
          mirrored={view.mirrored}
          figureNorm={figureNorm}
          measuring={measuring}
        />
      ) : (
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            p: 2,
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        </Box>
      )}

      {/* bottom band: resize handle (the panel is anchored to the right) */}
      <Box
        sx={{
          position: "relative",
          flexShrink: 0,
          height: 20,
          borderTop: "1px solid",
          borderColor: "panel.border",
          bgcolor: "panel.headerBg",
        }}
      >
        <PanelResizeHandle
          onMouseDown={handleResizeMouseDown}
          onDoubleClick={resetSize}
          corner="bottom-left"
        />
      </Box>
    </Paper>
  );
}
