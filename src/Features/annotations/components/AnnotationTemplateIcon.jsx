import { useMemo } from "react";
import { useSelector } from "react-redux";

import { Box, useTheme } from "@mui/material";
import { lighten } from "@mui/material/styles";
import { WidgetsOutlined as BlockIcon } from "@mui/icons-material";

import { resolveShapeCategory } from "Features/annotations/constants/drawingShapes.jsx";
import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import useObject3DTopView from "Features/object3D/hooks/useObject3DTopView";
import getAnnotationBandConfig from "Features/annotations/utils/getAnnotationBandConfig";
import FillPatternLayers from "Features/fillPatterns/components/FillPatternLayers";
import { getAnnotationFillPattern } from "Features/fillPatterns/utils/getFillPatternMetrics";
import getAnnotationTerminationConfig from "Features/annotations/utils/getAnnotationTerminationConfig";
import {
  getPointCornerRadius,
  isSquarePointVariant,
} from "Features/annotations/constants/pointVariants";
import getAnnotationSvgIcon, {
  SVG_ICON_SIZE_RATIO,
} from "Features/annotations/utils/getAnnotationSvgIcon";
import {
  getCirculationArrowPathForSpan,
  getCirculationLegendProps,
} from "Features/annotations/utils/getCirculationArrowPath";

// `use3D` lets a caller force the 2D/3D swatch color; when omitted the icon
// follows the active editor (3D editor => color3D/opacity3D). Same precedence
// as makeMaterial: color3D ?? 2Dcolor, opacity3D ?? 2Dopacity.
// `revolutionAxisVertical` swaps the REVOLUTION_AXIS glyph from the plan view
// (circle + centre point) to the elevation one (inverted T placement).
// A missing template (row still loading, deleted annotation) renders the
// neutral grey glyph.
const EMPTY_TEMPLATE = {};

export default function AnnotationTemplateIcon({
  template: templateProp,
  size = 20,
  spriteImage,
  use3D,
  revolutionAxisVertical,
}) {
  // helpers

  const theme = useTheme();
  const template = templateProp ?? EMPTY_TEMPLATE;
  const shape = resolveDrawingShape(template);
  const topViewUrl = useObject3DTopView(template?.object3D, {
    color:
      template?.color2DEnabled && template?.color2D ? template.color2D : null,
  });
  const shapeType = resolveShapeCategory(shape);

  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const is3D = use3D ?? isThreedFamilyViewerKey(effectiveViewerKey);

  const twoDColor =
    shapeType === "polyline"
      ? (template.strokeColor ?? template.fillColor ?? "#999")
      : (template.fillColor ?? template.strokeColor ?? "#999");
  const twoDOpacity =
    shapeType === "polyline"
      ? (template.strokeOpacity ?? 1)
      : (template.fillOpacity ?? 1);

  const color = is3D && template.color3D ? template.color3D : twoDColor;
  const opacity = is3D ? (template.opacity3D ?? twoDOpacity) : twoDOpacity;
  const fillType = template.fillType;
  const isDashedStroke = template.strokeType === "DASHED";
  // COMPONENT: the line sits lower, the « C » badge takes the top right.
  const lineY = shape === "COMPONENT" ? 12 : 10;
  // Support symbols: "Bande" pattern of a POLYLINE template (its STRIP rows),
  // "Terminaison" of a POINT template.
  const bandStyle =
    shape === "POLYLINE" ? getAnnotationBandConfig(template).style : "NONE";
  const hasBandPattern = bandStyle !== "NONE";
  const bandHatchDx = { HATCH_45: 4, HATCH_90: 0, HATCH_135: -4 }[bandStyle];
  const termination =
    shape === "POINT" ? getAnnotationTerminationConfig(template) : null;
  const isTermination = Boolean(termination?.enabled);
  // POINT « Contenu SVG »: the glyph is 14 px wide in the 20 px viewBox.
  const svgIcon = getAnnotationSvgIcon(template);
  const svgIconPx = 14 * SVG_ICON_SIZE_RATIO;

  // helpers - light color detection

  const isLightColor = useMemo(() => {
    if (!color) return false;
    const hex = color.replace("#", "");
    if (hex.length < 6) return false;
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.85;
  }, [color]);

  // helpers - hatching

  const isHatching = fillType === "HATCHING" || fillType === "HATCHING_LEFT";
  const hatchingAngle = fillType === "HATCHING_LEFT" ? -45 : 45;

  // « Motif » (fillType PATTERN): the pattern itself, 1 mm = 1 unit of the
  // 20 × 20 view box.
  const fillPatternDef = getAnnotationFillPattern(template);

  const patternId = useMemo(() => {
    if (!isHatching) return null;
    return `hatching-${Math.random().toString(36).slice(2, 8)}`;
  }, [isHatching]);

  // helpers - sprite

  const hasSprite =
    shapeType === "circle" && spriteImage?.url && template.iconKey;
  const spriteOffset = useMemo(() => {
    if (!hasSprite) return null;
    const { iconKeys, columns, tile } = spriteImage;
    const index = iconKeys?.indexOf(template.iconKey);
    if (index == null || index < 0) return null;
    const col = index % columns;
    const row = Math.floor(index / columns);
    return { x: col * tile, y: row * tile, tile };
  }, [hasSprite, spriteImage, template.iconKey]);

  // render — OBJECT_3D template: show the 2D top view of the object
  if (shape === "OBJECT_3D" && topViewUrl) {
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          borderRadius: 0.5,
          overflow: "hidden",
          border: "1px solid",
          borderColor: "divider",
        }}
      >
        <Box
          component="img"
          src={topViewUrl}
          sx={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            display: "block",
          }}
        />
      </Box>
    );
  }

  // render — BLOCK template / block instance (Features/blocks)
  if (shape === "BLOCK" || template.type === "BLOCK_INSTANCE") {
    return (
      <BlockIcon
        sx={{ fontSize: size, flexShrink: 0, color: "primary.main" }}
      />
    );
  }

  // render — SYSTEM template with an illustration: show it
  if (shape === "SYSTEM" && template.image?.imageUrlClient) {
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          borderRadius: 0.5,
          overflow: "hidden",
          border: "1px solid",
          borderColor: "divider",
        }}
      >
        <Box
          component="img"
          src={template.image.imageUrlClient}
          sx={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      </Box>
    );
  }

  // render — IMAGE template: show image preview or image icon
  if (shape === "IMAGE") {
    const imgUrl = template.image?.imageUrlClient;
    if (imgUrl) {
      return (
        <Box
          sx={{
            width: size,
            height: size,
            flexShrink: 0,
            borderRadius: 0.5,
            overflow: "hidden",
            border: "1px solid",
            borderColor: "divider",
          }}
        >
          <Box
            component="img"
            src={imgUrl}
            sx={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
        </Box>
      );
    }
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20">
          <rect
            x="2"
            y="3"
            width="16"
            height="14"
            rx="2"
            fill="none"
            stroke="#999"
            strokeWidth="1.5"
          />
          <circle cx="7" cy="8" r="2" fill="#999" />
          <polyline
            points="2,15 7,10 11,14 14,11 18,15"
            fill="none"
            stroke="#999"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      </Box>
    );
  }

  // render — LABEL template: rectangle with text inside
  if (shape === "LABEL") {
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20">
          <rect
            x="1"
            y="4"
            width="18"
            height="12"
            rx="2"
            fill={color}
            opacity={opacity}
            stroke={isLightColor ? "#bbb" : "none"}
            strokeWidth={isLightColor ? 1 : 0}
          />
          <text
            x="10"
            y="13"
            textAnchor="middle"
            fontSize="7"
            fontWeight="bold"
            fill={isLightColor ? "#666" : "#fff"}
            fontFamily="sans-serif"
          >
            Ab
          </text>
        </svg>
      </Box>
    );
  }

  // render — TABLE template: grid glyph (the table has no main colour).
  if (shape === "TABLE") {
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20">
          <rect
            x="2"
            y="4"
            width="16"
            height="12"
            rx="1"
            fill="#ffffff"
            stroke="#000000"
            strokeWidth={1.2}
          />
          <path
            d="M2 8 H18 M2 12 H18 M7.5 4 V16 M12.5 4 V16"
            fill="none"
            stroke="#000000"
            strokeWidth={1}
          />
        </svg>
      </Box>
    );
  }

  // render — FREE_TEXT template: text box glyph. fillColor is the box
  // BACKGROUND here (often white / disabled), so the glyph reads through
  // textColor instead of the generic colored-circle fallback.
  if (shape === "FREE_TEXT") {
    const boxFill =
      template.hasBackground === false
        ? "none"
        : (template.fillColor ?? "#ffffff");
    const textC = template.textColor ?? "#000000";
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20">
          <rect
            x="1"
            y="4"
            width="18"
            height="12"
            rx="2"
            fill={boxFill}
            stroke={
              template.hasBorder ? (template.borderColor ?? "#000000") : "#bbb"
            }
            strokeWidth={1}
            strokeDasharray={template.hasBorder ? "none" : "2 2"}
          />
          <text
            x="10"
            y="13.5"
            textAnchor="middle"
            fontSize="10"
            fontWeight="bold"
            fill={textC}
            fontFamily="sans-serif"
          >
            T
          </text>
        </svg>
      </Box>
    );
  }

  // render — REVOLUTION_AXIS template: circle + centre point on the plan
  // (same glyph as the "Cercle centre/rayon" drawing tool), inverted T on a
  // vertical base map (the axis placement mark).
  if (shape === "REVOLUTION_AXIS") {
    const strokeC = isLightColor ? "#bbb" : color;
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20">
          {revolutionAxisVertical ? (
            <g opacity={opacity}>
              <line
                x1="10"
                y1="3"
                x2="10"
                y2="16"
                stroke={strokeC}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <line
                x1="4"
                y1="16"
                x2="16"
                y2="16"
                stroke={strokeC}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
          ) : (
            <g opacity={opacity}>
              <circle
                cx="10"
                cy="10"
                r="7"
                fill="none"
                stroke={strokeC}
                strokeWidth="2"
              />
              <circle cx="10" cy="10" r="2.2" fill={strokeC} />
            </g>
          )}
        </svg>
      </Box>
    );
  }

  // render — DETAIL template: bubble with a letter + small arrow
  if (shape === "DETAIL") {
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20">
          <circle
            cx="8"
            cy="10"
            r="6"
            fill="#ffffff"
            stroke={isLightColor ? "#bbb" : color}
            strokeWidth="2"
            opacity={opacity}
          />
          <text
            x="8"
            y="13"
            textAnchor="middle"
            fontSize="8"
            fontWeight="bold"
            fill="#000000"
            fontFamily="sans-serif"
          >
            A
          </text>
          <path
            d="M19 10 L14.2 7.8 L14.2 12.2 Z"
            fill={isLightColor ? "#bbb" : color}
            opacity={opacity}
          />
        </svg>
      </Box>
    );
  }

  // render — CIRCULATION template: the band (lighter tint) with an arrow
  // inside, each with its own opacity.
  if (shape === "CIRCULATION") {
    const circulation = getCirculationLegendProps(
      { drawingShape: "CIRCULATION" },
      template
    );
    let bandColor = color;
    try {
      bandColor = lighten(color, 0.35);
    } catch {
      // keep color as is
    }
    const d = getCirculationArrowPathForSpan({
      span: 14,
      headHeight: 6,
      arrowRight: circulation.arrowRight,
      arrowLeft: circulation.arrowLeft,
    });
    return (
      <Box
        sx={{
          width: size,
          height: size,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20">
          <rect
            x="1"
            y="5"
            width="18"
            height="10"
            rx="2"
            fill={bandColor}
            fillOpacity={opacity}
            stroke={isLightColor ? "#bbb" : "none"}
            strokeWidth={isLightColor ? 1 : 0}
          />
          <path
            d={d}
            transform="translate(10, 10)"
            fill={isLightColor ? "#999" : color}
            fillOpacity={circulation.arrowOpacity}
          />
        </svg>
      </Box>
    );
  }

  if (hasSprite && spriteOffset) {
    const { url, columns, rows, tile } = spriteImage;
    const scale = (size - 8) / tile;
    const spriteW = columns * tile;
    const spriteH = rows * tile;
    return (
      <Box
        sx={{
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: "50%",
          bgcolor: color,
          opacity,
        }}
      >
        <Box
          sx={{
            width: size,
            height: size,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Box>
            <Box
              sx={{
                width: tile,
                height: tile,
                backgroundImage: `url(${url})`,
                backgroundPosition: `-${spriteOffset.x}px -${spriteOffset.y}px`,
                backgroundSize: `${spriteW}px ${spriteH}px`,
                backgroundRepeat: "no-repeat",
                transform: `scale(${scale})`,
                transformOrigin: "center",
              }}
            />
          </Box>
        </Box>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg width={size} height={size} viewBox="0 0 20 20">
        {isHatching && (
          <defs>
            <pattern
              id={patternId}
              width="4"
              height="4"
              patternUnits="userSpaceOnUse"
              patternTransform={`rotate(${hatchingAngle})`}
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="4"
                stroke={color}
                strokeWidth="1.5"
              />
            </pattern>
          </defs>
        )}

        {isTermination && (
          <g opacity={opacity}>
            <line
              x1="9"
              y1="10"
              x2="18"
              y2="10"
              stroke={color}
              strokeWidth="1.5"
            />
            <line
              x1="9"
              y1="3"
              x2="9"
              y2="17"
              stroke={color}
              strokeWidth={termination.style === "DOTS" ? 1.5 : 2.5}
            />
            {[6, 10, 14].map((y) =>
              termination.style === "DOTS" ? (
                <circle key={y} cx="6.5" cy={y} r="1.7" fill={color} />
              ) : (
                <line
                  key={y}
                  x1="9"
                  y1={y - 2}
                  x2="5"
                  y2={y + 2}
                  stroke={color}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              )
            )}
          </g>
        )}
        {hasBandPattern && (
          <g opacity={opacity}>
            <line
              x1="2"
              y1="7"
              x2="18"
              y2="7"
              stroke={color}
              strokeWidth={bandStyle === "DOTS" ? 1.5 : 2.5}
            />
            {[5, 10, 15].map((x) =>
              bandStyle === "DOTS" ? (
                <circle key={x} cx={x} cy="10.2" r="2" fill={color} />
              ) : (
                <line
                  key={x}
                  x1={x}
                  y1="7"
                  x2={x - bandHatchDx}
                  y2="14"
                  stroke={color}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              )
            )}
          </g>
        )}
        {shapeType === "circle" &&
          !isTermination &&
          shape === "POINT" &&
          isSquarePointVariant(template.variant) && (
            <rect
              x="3"
              y="3"
              width="14"
              height="14"
              rx={getPointCornerRadius(template.variant, 14) || 1}
              fill={color}
              opacity={opacity}
              stroke={isLightColor ? "#bbb" : "none"}
              strokeWidth={isLightColor ? 1 : 0}
            />
          )}
        {shapeType === "circle" &&
          !isTermination &&
          !(shape === "POINT" && isSquarePointVariant(template.variant)) && (
            <circle
              cx="10"
              cy="10"
              r="7"
              fill={color}
              opacity={opacity}
              stroke={isLightColor ? "#bbb" : "none"}
              strokeWidth={isLightColor ? 1 : 0}
            />
          )}
        {/* « Contenu SVG » pictogram, centred in the point */}
        {shapeType === "circle" &&
          !isTermination &&
          shape === "POINT" &&
          svgIcon && (
            <image
              href={svgIcon.dataUrl}
              x={10 - svgIconPx / 2}
              y={10 - svgIconPx / 2}
              width={svgIconPx}
              height={svgIconPx}
              preserveAspectRatio="xMidYMid meet"
              opacity={opacity}
            />
          )}
        {shapeType === "polyline" && !hasBandPattern && isLightColor && (
          <line
            x1="2"
            y1={lineY}
            x2="18"
            y2={lineY}
            stroke="#bbb"
            strokeWidth="5.5"
            strokeLinecap={isDashedStroke ? "butt" : "round"}
            strokeDasharray={isDashedStroke ? "4 2" : undefined}
          />
        )}
        {shapeType === "polyline" && !hasBandPattern && (
          <line
            x1="2"
            y1={lineY}
            x2="18"
            y2={lineY}
            stroke={color}
            strokeWidth="4"
            // DASHED stroke: three dashes instead of the plain line
            strokeLinecap={isDashedStroke ? "butt" : "round"}
            strokeDasharray={isDashedStroke ? "4 2" : undefined}
            opacity={opacity}
          />
        )}
        {shapeType === "rectangle" && fillPatternDef && (
          <g opacity={opacity}>
            <FillPatternLayers
              d="M2 3H18V17H2Z"
              fillPattern={fillPatternDef}
              unitPx={1}
              lineWidthPx={0.8}
              color={color}
              origin={{ x: 2, y: 17 }}
            />
            <rect
              x="2"
              y="3"
              width="16"
              height="14"
              rx="2"
              fill="none"
              stroke={color}
              strokeWidth="1"
            />
          </g>
        )}
        {shapeType === "rectangle" && !isHatching && !fillPatternDef && (
          <rect
            x="2"
            y="3"
            width="16"
            height="14"
            rx="2"
            fill={color}
            opacity={opacity}
            stroke={isLightColor ? "#bbb" : "none"}
            strokeWidth={isLightColor ? 1 : 0}
          />
        )}
        {shapeType === "rectangle" && isHatching && (
          <g opacity={opacity}>
            <rect
              x="2"
              y="3"
              width="16"
              height="14"
              rx="2"
              fill={`url(#${patternId})`}
            />
            <rect
              x="2"
              y="3"
              width="16"
              height="14"
              rx="2"
              fill="none"
              stroke={color}
              strokeWidth="1"
            />
          </g>
        )}
        {/* « Composant » badge: a small secondary disc with a "C", top right */}
        {(shape === "COMPONENT" || shape === "COMPONENT_POLYGON") && (
          <g>
            <circle
              cx="15"
              cy="5"
              r="4.5"
              fill={theme.palette.secondary.main}
              stroke="#fff"
              strokeWidth="1"
            />
            <text
              x="15"
              y="7.4"
              textAnchor="middle"
              fontSize="6.5"
              fontWeight="bold"
              fill="#fff"
              fontFamily="sans-serif"
            >
              C
            </text>
          </g>
        )}
      </svg>
    </Box>
  );
}
