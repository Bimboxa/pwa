import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { useSelector } from "react-redux";

import { usePxSizingMode } from "../hooks/usePxSizing";

import getAnnotationStrokeWidthPx from "Features/geometry/utils/getAnnotationStrokeWidthPx";
import getCotePageScale from "Features/annotations/utils/getCotePageScale";
import getAnnotationSvgIcon, {
  SVG_ICON_SIZE_RATIO,
} from "Features/annotations/utils/getAnnotationSvgIcon";
import {
  getPointCornerRadius,
  isSquarePointVariant,
} from "Features/annotations/constants/pointVariants";

import { getTextPageScale } from "Features/annotations/constants/freeTextConstants";

const POINT_GHOST_RADIUS_PX = 8;

function pointsToAttr(points) {
  return points.map((p) => `${p.x},${p.y}`).join(" ");
}

function offsetPolyline(pts, distance) {
  const len = pts.length;
  if (len < 2) return [];
  const lines = [];
  for (let i = 0; i < len - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const segLen = Math.hypot(dx, dy);
    if (segLen === 0) continue;
    const ux = dx / segLen;
    const uy = dy / segLen;
    const nx = -uy;
    const ny = ux;
    lines.push({
      p: { x: pts[i].x + nx * distance, y: pts[i].y + ny * distance },
      v: { x: ux, y: uy },
      segLen,
    });
  }
  if (lines.length === 0) return [];
  const result = [lines[0].p];
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    const curr = lines[i];
    const cross = prev.v.x * curr.v.y - prev.v.y * curr.v.x;
    if (Math.abs(cross) < 1e-5) {
      result.push(curr.p);
    } else {
      const dp = { x: curr.p.x - prev.p.x, y: curr.p.y - prev.p.y };
      const t = (dp.x * curr.v.y - dp.y * curr.v.x) / cross;
      result.push({ x: prev.p.x + t * prev.v.x, y: prev.p.y + t * prev.v.y });
    }
  }
  const last = lines[lines.length - 1];
  result.push({
    x: last.p.x + last.v.x * last.segLen,
    y: last.p.y + last.v.y * last.segLen,
  });
  return result;
}

function stripPathD(pts, distance) {
  if (pts.length < 2) return "";
  const offset = offsetPolyline(pts, distance);
  if (offset.length < 2) return "";
  const all = [...pts, ...offset.reverse()];
  return "M " + all.map((p) => `${p.x} ${p.y}`).join(" L ") + " Z";
}

// Symmetric stroke band around the centerline (±width/2 on each side) — the
// POLYLINE equivalent of stripPathD.
function strokeBandPathD(pts, width) {
  if (pts.length < 2 || !(width > 0)) return "";
  const left = offsetPolyline(pts, width / 2);
  const right = offsetPolyline(pts, -width / 2);
  if (left.length < 2 || right.length < 2) return "";
  const all = [...left, ...right.reverse()];
  return "M " + all.map((p) => `${p.x} ${p.y}`).join(" L ") + " Z";
}

// POLYLINE stroke width in REFERENCE px (same CM / PX conversion as
// buildExclusionMask, without the /imageScale since we render in ref space).
function getPolylineWidthRefPx(ann, meterByPx) {
  const sw = ann?.strokeWidth ?? 0;
  if (!sw) return 0;
  return ann.strokeWidthUnit === "CM" && meterByPx > 0
    ? Math.abs((sw * 0.01) / meterByPx)
    : Math.abs(sw);
}

// POINT ghost: the point at the size it will have once pasted, same sizing
// rules as NodePointStatic — and as cheap:
// - PX: constant on screen. The scale is a CSS calc() on the --map-zoom
//   variable of the viewport, so a zoom costs no React render;
// - CM: a physical size, static geometry in source px (the group's
//   crossMapScale converts it to the target map).
// `groupScale` / `rotationDeg` / `flipX` describe the parent group transform:
// a point is neither scaled, turned nor mirrored by a paste, so they are
// undone here.
function PastePointGhost({
  item,
  meterByPx,
  containerK,
  groupScale,
  rotationDeg,
  flipX,
}) {
  const ann = item.annotation;
  const { variant, sizeUnit } = ann;
  const size = Number(ann.size) || 20;
  const fillColor = ann.fillColor || "#2196f3";
  const isCm = sizeUnit === "CM" && meterByPx > 0;

  const isPagePx = usePxSizingMode() === "PAGE";

  const sizeInLocalUnits = isCm ? size / 100 / meterByPx : size;
  const half = sizeInLocalUnits / 2;

  let scaleTransform;
  if (isCm) scaleTransform = "scale(1)";
  else if (isPagePx)
    scaleTransform = `scale(${getCotePageScale(ann) / (groupScale || 1)})`;
  else
    scaleTransform = `scale(calc(1 / (var(--map-zoom, 1) * ${
      (containerK || 1) * (groupScale || 1)
    })))`;

  const svgIcon = getAnnotationSvgIcon(ann);
  const svgIconSize = sizeInLocalUnits * SVG_ICON_SIZE_RATIO;

  return (
    <g
      transform={
        `translate(${item.basePoint.x} ${item.basePoint.y}) ` +
        `scale(${flipX ? -1 : 1} 1) rotate(${-rotationDeg})`
      }
      opacity={0.75}
      style={{ pointerEvents: "none" }}
    >
      <g style={{ transform: scaleTransform }}>
        {isSquarePointVariant(variant) ? (
          <rect
            x={-half}
            y={-half}
            width={sizeInLocalUnits}
            height={sizeInLocalUnits}
            rx={getPointCornerRadius(variant, sizeInLocalUnits)}
            fill={fillColor}
            fillOpacity={ann.fillOpacity ?? 1}
          />
        ) : (
          <circle
            r={half}
            fill={fillColor}
            fillOpacity={ann.fillOpacity ?? 1}
          />
        )}
        {svgIcon && (
          <image
            href={svgIcon.dataUrl}
            x={-svgIconSize / 2}
            y={-svgIconSize / 2}
            width={svgIconSize}
            height={svgIconSize}
            preserveAspectRatio="xMidYMid meet"
          />
        )}
      </g>
    </g>
  );
}

// One ghost shape per clipboard item, drawn in absolute base-px coords. The
// parent <g> carries the single rigid transform that places the whole group.
function renderItem(item, key, meterByPx, pointGhostProps) {
  const ann = item.annotation;
  const type = ann?.type;
  const strokeColor = ann?.strokeColor || "#2196f3";
  const fillColor = ann?.fillColor || "rgba(33, 150, 243, 0.2)";

  if (
    type === "IMAGE" &&
    item.baseImageCorners?.length === 3 &&
    item.imageAsset
  ) {
    const [o, x, y] = item.baseImageCorners;
    return (
      <image
        href={`data:image/png;base64,${item.imageAsset.base64}`}
        width={1}
        height={1}
        preserveAspectRatio="none"
        opacity={item.annotation.opacity ?? 1}
        transform={`matrix(${x.x - o.x} ${x.y - o.y} ${y.x - o.x} ${y.y - o.y} ${o.x} ${o.y})`}
      />
    );
  }
  if (type === "RECTANGLE" && item.baseRectangleCorners?.length) {
    return (
      <polygon
        key={key}
        points={item.baseRectangleCorners.map((p) => `${p.x},${p.y}`).join(" ")}
        fill={fillColor}
        stroke={ann?.fillColor || strokeColor}
        strokeWidth={2}
        strokeDasharray="6 4"
        vectorEffect="non-scaling-stroke"
        opacity={0.8}
        style={{ pointerEvents: "none" }}
      />
    );
  }
  if (type === "POLYGON" && item.basePoints?.length) {
    const outerD =
      "M " + item.basePoints.map((p) => `${p.x} ${p.y}`).join(" L ") + " Z";
    const cutsD = (item.baseCuts || [])
      .map((cut) =>
        cut.points?.length
          ? "M " + cut.points.map((p) => `${p.x} ${p.y}`).join(" L ") + " Z"
          : ""
      )
      .filter(Boolean)
      .join(" ");
    return (
      <path
        key={key}
        d={cutsD ? `${outerD} ${cutsD}` : outerD}
        fill={fillColor}
        fillRule="evenodd"
        stroke={strokeColor}
        strokeWidth={2}
        strokeDasharray="6 4"
        vectorEffect="non-scaling-stroke"
        opacity={0.8}
        style={{ pointerEvents: "none" }}
      />
    );
  }

  // COTE and RULER preview as their bare measured polyline — the cotes
  // themselves are re-derived once the paste lands.
  if ((type === "COTE" || type === "RULER") && item.basePoints?.length) {
    return (
      <polyline
        key={key}
        points={pointsToAttr(item.basePoints)}
        fill="none"
        stroke={strokeColor}
        strokeWidth={2}
        strokeDasharray="6 4"
        vectorEffect="non-scaling-stroke"
        opacity={0.9}
        style={{ pointerEvents: "none" }}
      />
    );
  }

  if (type === "POLYLINE" && item.basePoints?.length) {
    // Show the real stroke thickness (like STRIP), not just the centerline.
    const bandD = strokeBandPathD(
      item.basePoints,
      getPolylineWidthRefPx(ann, meterByPx)
    );
    return (
      <g key={key}>
        {bandD && (
          <path
            d={bandD}
            fill={fillColor}
            opacity={0.4}
            stroke="none"
            style={{ pointerEvents: "none" }}
          />
        )}
        <polyline
          points={pointsToAttr(item.basePoints)}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
          opacity={0.9}
          style={{ pointerEvents: "none" }}
        />
      </g>
    );
  }

  if (type === "STRIP" && item.basePoints?.length) {
    const width =
      item.stripWidthPx ?? Math.abs(getAnnotationStrokeWidthPx(ann, meterByPx));
    const orientation = item.stripOrientation ?? ann.stripOrientation ?? 1;
    const d = stripPathD(item.basePoints, orientation * width);
    return (
      <g key={key}>
        {d && (
          <path
            d={d}
            fill={fillColor}
            opacity={0.4}
            stroke="none"
            style={{ pointerEvents: "none" }}
          />
        )}
        <polyline
          points={pointsToAttr(item.basePoints)}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
          opacity={0.9}
          style={{ pointerEvents: "none" }}
        />
      </g>
    );
  }

  // POINT previews at its real size (see PastePointGhost).
  if (type === "POINT" && item.basePoint) {
    return (
      <PastePointGhost
        key={key}
        item={item}
        meterByPx={meterByPx}
        {...pointGhostProps}
      />
    );
  }

  // DETAIL previews as a simple circle at its arrow tip — the bubble itself
  // is sized from its text and re-rendered once the paste lands.
  if (
    (type === "MARKER" || type === "DETAIL") &&
    item.basePoint
  ) {
    return (
      <circle
        key={key}
        cx={item.basePoint.x}
        cy={item.basePoint.y}
        r={POINT_GHOST_RADIUS_PX}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={2}
        strokeDasharray="4 3"
        vectorEffect="non-scaling-stroke"
        opacity={0.9}
        style={{ pointerEvents: "none" }}
      />
    );
  }

  // FREE_TEXT previews as its text, centred on the box anchor like the placed
  // annotation (the real box is measured from the DOM once the paste lands).
  if (type === "FREE_TEXT" && item.baseLabelPoint) {
    const fontPx =
      (ann.fontSize ?? 14) *
      getTextPageScale({
        pagePxPerPt: item.pagePxPerPt ?? ann.pagePxPerPt,
        pageFormat: ann.pageFormat,
        imageLongSidePx: item.imageLongSidePx ?? ann.imageLongSidePx,
      });
    const lines = String(ann.textContent ?? "").split("\n");
    const lineHeight = fontPx * 1.2;
    const firstBaseline =
      item.baseLabelPoint.y - (lines.length * lineHeight) / 2 + fontPx;
    return (
      <text
        key={key}
        x={item.baseLabelPoint.x}
        textAnchor="middle"
        fontSize={fontPx}
        fontFamily={ann.fontFamily ?? "Roboto"}
        fontWeight={ann.fontWeight ?? "normal"}
        fill={ann.textColor || "#2196f3"}
        opacity={0.8}
        style={{ pointerEvents: "none" }}
      >
        {lines.map((line, i) => (
          <tspan
            key={i}
            x={item.baseLabelPoint.x}
            y={firstBaseline + i * lineHeight}
          >
            {line}
          </tspan>
        ))}
      </text>
    );
  }

  return null;
}

// eslint-disable-next-line react/prop-types
const PasteAnnotationPreviewLayer = forwardRef(({ meterByPx = 0, containerK = 1 }, ref) => {
  const pasteClipboard = useSelector((s) => s.mapEditor.pasteClipboard);
  const pasteTransform = useSelector((s) => s.mapEditor.pasteTransform);

  const groupRef = useRef(null);
  const lastCursorRef = useRef(null);

  const items = pasteClipboard?.items;
  const sourceCenter = pasteClipboard?.sourceCenter;

  // Cross-map paste: shapes are drawn in SOURCE-map pixel space, so the group
  // is rescaled by sourceMeterByPx / targetMeterByPx — the same factor
  // pasteAnnotationService applies at commit (real-world size preserved).
  const sourceMeterByPx = pasteClipboard?.sourceMeterByPx;
  const crossMapScale =
    sourceMeterByPx > 0 && meterByPx > 0 ? sourceMeterByPx / meterByPx : 1;

  // The whole group shares one rigid transform: scale → flip → rotate around
  // the group source center → translate that center onto the cursor. SVG
  // applies right to left, so this matches applyPasteTransformToPoints exactly
  // (uniform scale commutes with the rotation).
  function applyTransform(cursorPos) {
    if (!groupRef.current || !cursorPos || !sourceCenter) return;
    const { rotationDeg = 0, flipX = false } = pasteTransform ?? {};
    const sx = flipX ? -1 : 1;
    const t =
      `translate(${cursorPos.x} ${cursorPos.y}) ` +
      `rotate(${rotationDeg}) ` +
      `scale(${sx * crossMapScale} ${crossMapScale}) ` +
      `translate(${-sourceCenter.x} ${-sourceCenter.y})`;
    groupRef.current.setAttribute("transform", t);
    groupRef.current.style.display = "block";
  }

  // Reapply with the last known cursor whenever clipboard/transform/target
  // scale change (e.g. user presses R or I, or switches base map).
  useEffect(() => {
    if (lastCursorRef.current) applyTransform(lastCursorRef.current);
  }, [pasteClipboard, pasteTransform, meterByPx]);

  useImperativeHandle(ref, () => ({
    updatePreview: (cursorPos) => {
      if (!cursorPos) return;
      lastCursorRef.current = cursorPos;
      applyTransform(cursorPos);
    },
    clearPreview: () => {
      lastCursorRef.current = null;
      if (groupRef.current) groupRef.current.style.display = "none";
    },
  }));

  if (!pasteClipboard || !items?.length) return null;

  return (
    <g
      ref={groupRef}
      className="paste-preview-layer"
      style={{ display: "none", pointerEvents: "none" }}
    >
      {/* Shapes live in source-px space: CM→px widths must use the SOURCE
          scale, the group crossMapScale converts them to target px. */}
      {items.map((item, idx) =>
        renderItem(
          item,
          idx,
          sourceMeterByPx > 0 ? sourceMeterByPx : meterByPx,
          {
            containerK,
            groupScale: crossMapScale,
            rotationDeg: pasteTransform?.rotationDeg ?? 0,
            flipX: Boolean(pasteTransform?.flipX),
          }
        )
      )}
    </g>
  );
});

PasteAnnotationPreviewLayer.displayName = "PasteAnnotationPreviewLayer";

export default PasteAnnotationPreviewLayer;
