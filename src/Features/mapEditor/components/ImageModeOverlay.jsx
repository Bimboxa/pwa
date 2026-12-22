// Screen-space overlay rendered when image mode is on.
//
// - Dims the viewport outside the capture rectangle (4 grey rects).
// - Draws the capture rectangle outline.
// - Renders the legend (NodeLegendStatic) at a draggable/resizable
//   position INSIDE the rectangle (zoom-independent). Its width / font size
//   are page points, scaled like the cartouche (k = frame px / page pt), so
//   the legend keeps the same printed size whatever the viewport.
//
// The legend body is the move target. A small SE-corner handle is the
// resize-width target. Both drags run on pointer events, so they work with a
// mouse and with a finger (touch-action: none keeps the browser from
// scrolling / zooming instead). The dim mask and rect border are pointer-events:
// none so the user can still pan/zoom the map underneath.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  setImageModeLegendOverlay,
  setImageModeLegendQtyRows,
} from "../mapEditorSlice";

import { IconButton } from "@mui/material";
import { Edit } from "@mui/icons-material";

import NodeLegendStatic from "Features/mapEditorGeneric/components/NodeLegendStatic";
import CaptureTitleBlockOverlay from "./CaptureTitleBlockOverlay";
import CaptureImagesOverlay from "./CaptureImagesOverlay";
import CaptureImagePrintZonesOverlay from "./CaptureImagePrintZonesOverlay";
import {
  selectImagesDisplayMode,
  selectImagesLinkLine,
  selectImagesLinkNumber,
  selectImagesPhotosHidden,
} from "Features/popperImages/popperImagesSlice";
import DialogEditCaptureLegend from "./DialogEditCaptureLegend";

import useBusinessObjectLegendQtiesById from "Features/businessObjects/hooks/useBusinessObjectLegendQtiesById";
import useCaptureAspectRatio from "../hooks/useCaptureAspectRatio";
import useCapturePageFormat from "../hooks/useCapturePageFormat";
import applyHardCodedQties from "Features/legend/utils/applyHardCodedQties";
import applyHiddenQties from "Features/legend/utils/applyHiddenQties";
import applyHiddenRows from "Features/legend/utils/applyHiddenRows";
import filterHiddenLegendItems from "Features/legend/utils/filterHiddenLegendItems";
import parseMainQtyLabel from "Features/legend/utils/parseMainQtyLabel";
import getCaptureRectBounds from "../utils/getCaptureRectBounds";
import { getPdfPageSize } from "../utils/captureMapAsPng";
import { selectCaptureRightInset } from "../utils/captureRightInset";
import {
  CAPTURE_BORDER_INSET,
  CAPTURE_BORDER_RADIUS,
  CAPTURE_BORDER_STROKE_WIDTH,
} from "../utils/captureBorderConstants";
import usePovTitleText from "Features/pov/hooks/usePovTitleText";
import usePovLogoUrl from "Features/pov/hooks/usePovLogoUrl";
import { selectPovFramingActive } from "Features/viewers/utils/effectiveViewerKey";

import theme from "Styles/theme";

const DIM_FILL = "rgba(0,0,0,0.45)";
const RECT_STROKE = "rgba(255,255,255,0.95)";
const HANDLE_SIZE = 12;
const HANDLE_HIT_SIZE = 32;
const EDIT_BUTTON_SIZE = 22;
// The drags start on pointerdown; the matching mouse / touch events are kept
// away from the editor underneath, which would pan or draw with them.
const stopPropagation = (e) => e.stopPropagation();
const STOP_EDITOR_GESTURE_PROPS = {
  onMouseDown: stopPropagation,
  onTouchStart: stopPropagation,
};
// legend width bounds, in page points
const MIN_LEGEND_WIDTH = 120;
const MAX_LEGEND_WIDTH = 600;

export default function ImageModeOverlay({
  viewportWidth,
  viewportHeight,
  legendItems,
  spriteImage,
  qtiesById: templateQtiesById,
  // Photos (IMAGE annotations) displayed by the host, in display order, and
  // the host's anchor projector (client px) — CaptureImagesOverlay draws
  // them as floating tiles when PopperImages is in "Ex situ".
  imageAnnotations,
  anchorProjector,
}) {
  const dispatch = useDispatch();

  // data

  const imagesDisplayMode = useSelector(selectImagesDisplayMode);
  const imagesLinkLine = useSelector(selectImagesLinkLine);
  const imagesLinkNumber = useSelector(selectImagesLinkNumber);
  const imagesHidden = useSelector(selectImagesPhotosHidden);
  const imagesOverlayVisible = useSelector((s) =>
    Boolean(s.mapEditor.imageModeImagesOverlay?.visible)
  );
  const svgRef = useRef(null);
  const getSvgRect = useCallback(
    () => svgRef.current?.getBoundingClientRect() ?? null,
    []
  );

  // Resolved ratio (preset key or the base map's numeric ratio for the
  // "BASE_MAP" option) — the watermark below keys on the raw preset string.
  const aspectRatio = useCaptureAspectRatio();
  const { format: pageFormat } = useCapturePageFormat();
  const overlay = useSelector((s) => s.mapEditor.imageModeLegendOverlay);
  const showWatermark = useSelector((s) => s.mapEditor.imageModeShowWatermark);
  const watermarkUrl = useSelector(
    (s) =>
      s.appConfig.value?.features?.watermark?.urlsByAspectRatio?.[
        s.mapEditor.imageModeAspectRatio
      ] ?? null
  );
  // Logo: the POV frame and the capture tool stamp the org / portfolio logo
  // (usePovLogoUrl — their Cadrage tab shows its preview), the "Export
  // rapide" one keeps the watermark asset.
  const showLogo = useSelector((s) => s.mapEditor.imageModeShowLogo);
  const povFramingActive = useSelector(selectPovFramingActive);
  const captureToolActive = useSelector((s) => s.mapEditor.captureToolActive);
  const povLogoUrl = usePovLogoUrl();
  const watermarkLogoUrl = useSelector(
    (s) => s.appConfig.value?.features?.watermark?.logoUrl ?? null
  );
  const logoUrl =
    povFramingActive || captureToolActive ? povLogoUrl : watermarkLogoUrl;
  const showBorder = useSelector((s) => s.mapEditor.imageModeBorder);
  const title = useSelector((s) => s.mapEditor.imageModeTitle);
  // Cartouche at the bottom-right of the frame — capture tool only.
  const showTitleBlock = useSelector((s) =>
    Boolean(s.mapEditor.imageModeTitleBlock?.visible)
  );
  const titleText = usePovTitleText();

  // When the right panel is open it floats over the viewport without
  // shrinking it; the capture rect is centered within the visible zone
  // ("Export rapide" panel, capture tool drawer). The POV viewer ignores the
  // panel on purpose: its frame must not move with the panel, so capture and
  // camera restore stay consistent. (selectCaptureRightInset owns the rule.)
  const rightInset = useSelector(selectCaptureRightInset);

  const rect = getCaptureRectBounds(
    viewportWidth,
    viewportHeight,
    aspectRatio,
    { rightInset }
  );

  // Legend scale: screen px per page pt, the same factor as the cartouche
  // (CaptureTitleBlockOverlay). overlay.width / overlay.fontSize are page
  // points; overlay.x / overlay.y stay screen px relative to the rect.
  const { pageWidth } = getPdfPageSize(aspectRatio, pageFormat);
  const k = pageWidth > 0 && rect.width > 0 ? rect.width / pageWidth : 1;
  const legendWidthPx = overlay.width * k;

  // Resolve x/y null → default top-right of the capture rect. As soon as
  // the user drags, x/y become numeric and stick.
  const DEFAULT_PADDING = 16;
  const resolvedX =
    overlay.x ?? Math.max(0, rect.width - legendWidthPx - DEFAULT_PADDING);
  const resolvedY = overlay.y ?? DEFAULT_PADDING;

  // While a business objects listing is the legend of the editors, the items
  // are its objects (buildBusinessObjectLegendItems): their quantities
  // replace the per-template ones.
  const businessObjectQtiesById = useBusinessObjectLegendQtiesById();
  const qtiesById = businessObjectQtiesById ?? templateQtiesById;

  // The items may carry the templates hidden in the legend
  // (includeHiddenInLegend on the legend hooks): they feed the legend editor
  // dialog through the Redux mirror below, never the rendered legend.
  // So do the rows removed from this legend only (overlay.rowHiddenById).
  const displayedLegendItems = useMemo(
    () =>
      filterHiddenLegendItems(
        applyHiddenRows(legendItems, overlay.rowHiddenById)
      ),
    [legendItems, overlay.rowHiddenById]
  );

  // Mirror the current legend rows (id / label / computed qty) to Redux so
  // the "Quantités manuelles" section of SectionCaptureLegend and the legend
  // editor dialog can edit the overrides without recomputing the legend data
  // (the 3D annotation set is owned by MainThreedEditor and unreachable from
  // the panel). Rows carry their listing section and the hiddenInLegend flag.
  const lastQtyRowsJsonRef = useRef("");
  useEffect(() => {
    const rows = [];
    let listingName = null;
    (legendItems ?? []).forEach((it) => {
      if (it.type === "listingName") {
        listingName = it.name;
        return;
      }
      if (!it.id) return;
      const computedLabel = qtiesById?.[it.id]?.mainQtyLabel ?? "";
      const { value: parsedValue, unit: parsedUnit } =
        parseMainQtyLabel(computedLabel);
      const unit = qtiesById?.[it.id]?.mainQtyUnit ?? parsedUnit;
      rows.push({
        id: it.id,
        label: it.label,
        listingName,
        hiddenInLegend: Boolean(it.hiddenInLegend),
        // business objects: the raw value (their label is formatted "1 234,5")
        computedValue: qtiesById?.[it.id]?.mainQtyValue ?? parsedValue,
        unit,
        computedLabel,
        // business objects legend: style + group title of the row
        ...(it.isBusinessObject
          ? {
              isBusinessObject: true,
              fillColor: it.fillColor,
              fillType: it.fillType,
              groupName: it.groupName ?? "",
            }
          : null),
      });
    });
    const json = JSON.stringify(rows);
    if (json === lastQtyRowsJsonRef.current) return;
    lastQtyRowsJsonRef.current = json;
    dispatch(setImageModeLegendQtyRows(rows));
  }, [legendItems, qtiesById, dispatch]);

  // legend editor dialog (capture tool only — opened by the Edit button)
  const [legendDialogOpen, setLegendDialogOpen] = useState(false);

  // measure legend height (provided by NodeLegendStatic, layout box → page
  // points, unaffected by the scale transform)
  const [legendHeight, setLegendHeight] = useState(60);
  const handleLegendSizeChange = useCallback(({ height }) => {
    setLegendHeight((prev) =>
      Math.abs(prev - height) < 1 ? prev : Math.max(20, height)
    );
  }, []);

  // drag state (refs to keep pointermove listener identity stable)
  const dragRef = useRef(null); // { type: "MOVE" | "RESIZE", startX, startY, base }
  const overlayRef = useRef(overlay);
  useEffect(() => {
    overlayRef.current = overlay;
  }, [overlay]);

  // commit overlay updates (throttle via rAF for smoothness)
  const rafIdRef = useRef(null);
  const pendingOverlayRef = useRef(null);
  const commitOverlay = useCallback(
    (next) => {
      pendingOverlayRef.current = next;
      if (rafIdRef.current) return;
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (pendingOverlayRef.current) {
          dispatch(setImageModeLegendOverlay(pendingOverlayRef.current));
          pendingOverlayRef.current = null;
        }
      });
    },
    [dispatch]
  );

  // global pointermove / pointerup during a drag (mouse and touch)
  useEffect(() => {
    function handleMove(e) {
      if (!dragRef.current) return;
      const { type, startX, startY, base } = dragRef.current;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (type === "MOVE") {
        const maxX = Math.max(0, rect.width - base.width * k);
        const maxY = Math.max(0, rect.height - 20);
        commitOverlay({
          ...base,
          x: clamp(base.x + dx, 0, maxX),
          y: clamp(base.y + dy, 0, maxY),
        });
      } else if (type === "RESIZE") {
        const next = clamp(
          base.width + dx / k,
          MIN_LEGEND_WIDTH,
          Math.min(MAX_LEGEND_WIDTH, (rect.width - base.x) / k)
        );
        commitOverlay({ ...base, width: next });
      }
    }
    function handleUp() {
      dragRef.current = null;
      document.body.style.cursor = "";
    }
    // A finger drag is the browser's to scroll with unless its touchmove is
    // cancelled — it would end the drag with a pointercancel.
    function handleTouchMove(e) {
      if (dragRef.current) e.preventDefault();
    }
    document.addEventListener("touchmove", handleTouchMove, { passive: false });
    document.addEventListener("pointermove", handleMove);
    document.addEventListener("pointerup", handleUp);
    document.addEventListener("pointercancel", handleUp);
    return () => {
      document.removeEventListener("touchmove", handleTouchMove);
      document.removeEventListener("pointermove", handleMove);
      document.removeEventListener("pointerup", handleUp);
      document.removeEventListener("pointercancel", handleUp);
    };
  }, [commitOverlay, rect.width, rect.height, k]);

  function startMove(e) {
    e.preventDefault();
    e.stopPropagation();
    // Seed the drag with resolved pixel values so dragging from the
    // default (null) position works smoothly.
    dragRef.current = {
      type: "MOVE",
      startX: e.clientX,
      startY: e.clientY,
      base: { ...overlayRef.current, x: resolvedX, y: resolvedY },
    };
    document.body.style.cursor = "grabbing";
  }

  function startResize(e) {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      type: "RESIZE",
      startX: e.clientX,
      startY: e.clientY,
      base: { ...overlayRef.current, x: resolvedX, y: resolvedY },
    };
    document.body.style.cursor = "ew-resize";
  }

  // legend origin in viewport coords
  const legendX = rect.left + resolvedX;
  const legendY = rect.top + resolvedY;
  const legendHeightPx = legendHeight * k;

  // render

  if (!viewportWidth || !viewportHeight) return null;

  return (
    <svg
      ref={svgRef}
      width={viewportWidth}
      height={viewportHeight}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        pointerEvents: "none",
        zIndex: 5,
      }}
    >
      {/* DIM MASK + CAPTURE RECT BORDER (hidden during capture) */}
      <g data-capture-hide>
        <rect
          x={0}
          y={0}
          width={viewportWidth}
          height={Math.max(0, rect.top)}
          fill={DIM_FILL}
        />
        <rect
          x={0}
          y={rect.top + rect.height}
          width={viewportWidth}
          height={Math.max(0, viewportHeight - rect.top - rect.height)}
          fill={DIM_FILL}
        />
        <rect
          x={0}
          y={rect.top}
          width={Math.max(0, rect.left)}
          height={rect.height}
          fill={DIM_FILL}
        />
        <rect
          x={rect.left + rect.width}
          y={rect.top}
          width={Math.max(0, viewportWidth - rect.left - rect.width)}
          height={rect.height}
          fill={DIM_FILL}
        />
        <rect
          x={rect.left}
          y={rect.top}
          width={rect.width}
          height={rect.height}
          fill="none"
          stroke={RECT_STROKE}
          strokeWidth={1}
          strokeDasharray="4 4"
        />
      </g>

      {/* ROUNDED BORDER (secondary color) — at capture time, pixels outside
          this path are made transparent (captureMapAsPng roundedBorderMask).
          data-capture-decor: border/title/watermark/logo are "decor" —
          excludable (AI-enhance input) or capturable alone (decor overlay
          composited over the enhanced image). */}
      {showBorder && (
        <rect
          data-capture-keep
          data-capture-decor
          x={rect.left + CAPTURE_BORDER_INSET}
          y={rect.top + CAPTURE_BORDER_INSET}
          width={Math.max(0, rect.width - 2 * CAPTURE_BORDER_INSET)}
          height={Math.max(0, rect.height - 2 * CAPTURE_BORDER_INSET)}
          rx={CAPTURE_BORDER_RADIUS}
          fill="none"
          stroke={theme.palette.secondary.main}
          strokeWidth={CAPTURE_BORDER_STROKE_WIDTH}
          style={{ pointerEvents: "none" }}
        />
      )}

      {/* TITLE BANNER: the POV description on a secondary-color rounded chip
          hugging the border's top-left corner — same origin and radius so the
          two shapes fit together. */}
      {title?.visible && titleText && (
        <TitleBanner
          x={rect.left + CAPTURE_BORDER_INSET}
          y={rect.top + CAPTURE_BORDER_INSET}
          maxWidth={rect.width * 0.7}
          text={titleText}
          fontSize={title.fontSize || 12}
        />
      )}

      {/* WATERMARK (above the map, below the legend).
          The SVG asset is authored in mid-grey (stroke #888); opacity
          on the `<image>` softens it further. */}
      {showWatermark && watermarkUrl && (
        <image
          data-capture-keep
          data-capture-decor
          href={watermarkUrl}
          x={rect.left}
          y={rect.top}
          width={rect.width}
          height={rect.height}
          preserveAspectRatio="xMidYMid meet"
          opacity={0.5}
          style={{ pointerEvents: "none" }}
        />
      )}

      {/* LOGO — bottom-right corner of the capture rect, inside a 200x50 box
          it fits into (any aspect ratio), with the same padding as the
          legend's default position. */}
      {showLogo &&
        logoUrl &&
        (() => {
          const LOGO_W = 200;
          const LOGO_H = 50;
          const x = rect.left + rect.width - LOGO_W - DEFAULT_PADDING;
          const y = rect.top + rect.height - LOGO_H - DEFAULT_PADDING;
          return (
            <image
              data-capture-keep
              data-capture-decor
              data-print-zones-avoid
              href={logoUrl}
              x={x}
              y={y}
              width={LOGO_W}
              height={LOGO_H}
              preserveAspectRatio="xMaxYMax meet"
              style={{ pointerEvents: "none" }}
            />
          );
        })()}

      {/* CARTOUCHE (title block) — bottom-right of the capture rect, sized
          from the exported page (CaptureTitleBlockOverlay). */}
      {captureToolActive && showTitleBlock && (
        <CaptureTitleBlockOverlay rect={rect} />
      )}

      {/* PHOTOS ZONE (ex situ tiles inside the capture rect), under the
          legend so the legend stays readable over it. */}
      {imagesDisplayMode === "EX_SITU" &&
        !imagesHidden &&
        imagesOverlayVisible &&
        imageAnnotations?.length > 0 && (
          <CaptureImagesOverlay
            rect={rect}
            images={imageAnnotations}
            showLines={imagesLinkLine}
            showNumbers={imagesLinkNumber}
            anchorProjector={anchorProjector}
            getSvgRect={getSvgRect}
            captureToolActive={captureToolActive}
            legendDefaultBottom={
              overlay.visible !== false &&
              overlay.x == null &&
              overlay.y == null
                ? legendHeightPx + 12
                : 0
            }
          />
        )}

      {/* PHOTOS PRINT ZONES (tiles along the 4 edges of the capture rect,
          clear of the cartouche / title / logo; the legend is not avoided). */}
      {imagesDisplayMode === "PRINT_ZONES" &&
        !imagesHidden &&
        imageAnnotations?.length > 0 && (
          <CaptureImagePrintZonesOverlay
            rect={rect}
            images={imageAnnotations}
            showLines={imagesLinkLine}
            showNumbers={imagesLinkNumber}
            anchorProjector={anchorProjector}
            svgRef={svgRef}
          />
        )}

      {/* LEGEND OVERLAY (inside the capture rect) */}
      {overlay.visible !== false && (
        <g
          data-capture-keep
          transform={`translate(${legendX}, ${legendY})`}
          onPointerDown={startMove}
          {...STOP_EDITOR_GESTURE_PROPS}
          style={{ cursor: "grab", touchAction: "none" }}
        >
          <g transform={`scale(${k})`}>
            {displayedLegendItems.length > 0 ? (
              <NodeLegendStatic
                legendItems={displayedLegendItems}
                spriteImage={spriteImage}
                legendFormat={{
                  x: 0,
                  y: 0,
                  width: overlay.width,
                  fontSize: overlay.fontSize,
                }}
                showQty={overlay.showQty}
                qtiesById={applyHiddenQties(
                  applyHardCodedQties(qtiesById, overlay.hardCodedQtiesById),
                  overlay.qtyHiddenById
                )}
                onSizeChange={handleLegendSizeChange}
                // opaque: the printed legend must not take the tint of the plan
                background="white"
              />
            ) : (
              // Empty-state placeholder: keeps the drag target alive even when
              // there are no items to render yet (annotations still loading, no
              // visible annotations, etc.).
              <g data-capture-hide>
                <rect
                  x={0}
                  y={0}
                  width={overlay.width}
                  height={legendHeight}
                  fill="rgba(255,255,255,0.85)"
                  stroke="#2196f3"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  rx={4}
                  style={{ pointerEvents: "auto" }}
                />
                <foreignObject
                  x={8}
                  y={8}
                  width={overlay.width - 16}
                  height={legendHeight - 16}
                >
                  <div
                    style={{
                      font: "12px sans-serif",
                      color: "#666",
                      pointerEvents: "auto",
                    }}
                  >
                    Légende vide
                  </div>
                </foreignObject>
              </g>
            )}
          </g>

          {/* EDIT button — top-right corner of the legend, capture tool only.
              data-capture-hide keeps it out of the PNG/PDF; the mousedown is
              stopped so clicking it never starts the legend drag. */}
          {captureToolActive && (
            <g data-capture-hide>
              <foreignObject
                x={legendWidthPx - EDIT_BUTTON_SIZE - 2}
                y={2}
                width={EDIT_BUTTON_SIZE}
                height={EDIT_BUTTON_SIZE}
                style={{ overflow: "visible" }}
              >
                <IconButton
                  size="small"
                  title="Modifier la légende"
                  onPointerDown={(e) => e.stopPropagation()}
                  {...STOP_EDITOR_GESTURE_PROPS}
                  onClick={() => setLegendDialogOpen(true)}
                  sx={{
                    pointerEvents: "auto",
                    width: EDIT_BUTTON_SIZE,
                    height: EDIT_BUTTON_SIZE,
                    color: "text.disabled",
                    "&:hover": {
                      color: "text.secondary",
                      bgcolor: "action.hover",
                    },
                  }}
                >
                  <Edit sx={{ fontSize: 13 }} />
                </IconButton>
              </foreignObject>
            </g>
          )}

          {/* SE resize handle (data-capture-hide) */}
          <g data-capture-hide>
            <rect
              x={legendWidthPx - HANDLE_SIZE / 2}
              y={legendHeightPx - HANDLE_SIZE / 2}
              width={HANDLE_SIZE}
              height={HANDLE_SIZE}
              fill="#2196f3"
              stroke="white"
              strokeWidth={1}
              rx={2}
              style={{ pointerEvents: "none" }}
            />
            {/* hit area: larger than the handle, for a finger */}
            <rect
              x={legendWidthPx - HANDLE_HIT_SIZE / 2}
              y={legendHeightPx - HANDLE_HIT_SIZE / 2}
              width={HANDLE_HIT_SIZE}
              height={HANDLE_HIT_SIZE}
              fill="transparent"
              style={{
                cursor: "ew-resize",
                pointerEvents: "auto",
                touchAction: "none",
              }}
              onPointerDown={startResize}
              {...STOP_EDITOR_GESTURE_PROPS}
            />
          </g>
        </g>
      )}

      {/* legend editor (MUI portal: rendered outside this svg) */}
      {captureToolActive && (
        <DialogEditCaptureLegend
          open={legendDialogOpen}
          onClose={() => setLegendDialogOpen(false)}
        />
      )}
    </svg>
  );
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// The chip is sized from the ACTUAL rendered text width (measured with
// getComputedTextLength once the <text> is in the DOM) so the horizontal
// padding is identical on both sides — the length-based estimate is only the
// first-paint fallback.
function TitleBanner({ x, y, maxWidth, text, fontSize }) {
  const textRef = useRef(null);
  const [textWidth, setTextWidth] = useState(null);

  useLayoutEffect(() => {
    const w = textRef.current?.getComputedTextLength?.();
    setTextWidth(w || null);
  }, [text, fontSize]);

  const padX = fontSize;
  const bannerH = Math.max(fontSize * 2.2, 2 * CAPTURE_BORDER_RADIUS);
  const measuredW = textWidth ?? text.length * fontSize * 0.62;
  const bannerW = Math.min(maxWidth, measuredW + 2 * padX);

  return (
    <g
      data-capture-keep
      data-capture-decor
      data-print-zones-avoid
      transform={`translate(${x}, ${y})`}
      style={{ pointerEvents: "none" }}
    >
      <rect
        x={0}
        y={0}
        width={bannerW}
        height={bannerH}
        rx={CAPTURE_BORDER_RADIUS}
        fill={theme.palette.secondary.main}
      />
      <text
        ref={textRef}
        x={padX}
        y={bannerH / 2}
        dominantBaseline="central"
        fontSize={fontSize}
        fontFamily="sans-serif"
        fontWeight={600}
        fill="#fff"
      >
        {text}
      </text>
    </g>
  );
}
