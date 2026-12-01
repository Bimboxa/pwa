import { useMemo } from "react";

import { Box, useTheme } from "@mui/material";

import NodeAnnotationStatic from "Features/mapEditorGeneric/components/NodeAnnotationStatic";

import getAnnotationOffsetLineConfig from "Features/annotations/utils/getAnnotationOffsetLineConfig";
import getAnnotationPropsFromAnnotationTemplateProps from "Features/annotations/utils/getAnnotationPropsFromAnnotationTemplateProps";
import getAnnotationTemplateProps from "Features/annotations/utils/getAnnotationTemplateProps";
import getCotePageScale from "Features/annotations/utils/getCotePageScale";
import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import { getPrintZonePxPerPt } from "Features/baseMaps/utils/printZone";
import { STRIP_DASH_DEFAULTS } from "Features/geometry/utils/getStripePolygons";

import {
  COMPONENT_ITEM_TYPE_POLYGON,
  COMPONENT_ITEM_TYPE_STRIP,
} from "../constants/componentConstants";
import getComponentChildSpecs from "../utils/getComponentChildSpecs";
import { isPolygonComponentTemplate } from "../utils/isComponentTemplate";

// Screen px of each of the two drawings (source / result).
const VIEW_WIDTH_PX = 72;
const VIEW_HEIGHT_PX = 84;
const SEGMENT_MARGIN_PX = 6;
// Free space kept around the widest drawing, as a ratio of its extent.
const FIT_MARGIN = 0.15;
// Screen px always left to the scaled (cm / pt) content.
const MIN_SCALED_HALF_WIDTH_PX = 8;
// Offset line label: gap to the line, in page pt (NodeOffsetLineStatic).
const OFFSET_LINE_TEXT_GAP_PT = 3;
const OFFSET_LINE_TEXT_BOX_PADDING_Y_PT = 1;
const STRIP_DEFAULT_WIDTH_PX = 20;
// Image px = cm when the base map has no scale (nothing is to scale then).
const FALLBACK_METER_BY_PX = 0.01;

// Schematic geometry, in units of the half extent of the drawing. Line: one
// segment, bottom to top. Surface: a square and a centered square hole.
const LINE_UNIT_POINTS = {
  p0: { x: 0, y: 1 },
  p1: { x: 0, y: -1 },
};
const SURFACE_HOLE_RATIO = 0.4;
const SURFACE_UNIT_POINTS = {
  o0: { x: -1, y: -1 },
  o1: { x: 1, y: -1 },
  o2: { x: 1, y: 1 },
  o3: { x: -1, y: 1 },
  h0: { x: -SURFACE_HOLE_RATIO, y: -SURFACE_HOLE_RATIO },
  h1: { x: SURFACE_HOLE_RATIO, y: -SURFACE_HOLE_RATIO },
  h2: { x: SURFACE_HOLE_RATIO, y: SURFACE_HOLE_RATIO },
  h3: { x: -SURFACE_HOLE_RATIO, y: SURFACE_HOLE_RATIO },
};
// Share of the view the square of a surface component takes (room is left
// for the bands drawn on its outer side).
const SURFACE_FILL_RATIO = 0.6;
// Screen px of each drawing of a surface component (a square view).
const SURFACE_VIEW_SIZE_PX = 60;

const toRefs = (ids) => ids.map((id) => ({ id }));

// 1 when the ring has a positive signed area (same rule as
// applyComponentService: a band of orientation 1 lies inside such a ring).
function getWindingSign(refs, coordById) {
  let area = 0;
  for (let i = 0; i < refs.length; i++) {
    const a = coordById[refs[i].id];
    const b = coordById[refs[(i + 1) % refs.length].id];
    area += a.x * b.y - b.x * a.y;
  }
  return area >= 0 ? 1 : -1;
}

// Lateral extent of an annotation around its line: `scaled` in image px
// (real-world cm, page pt), `screen` in screen px (PX widths, constant on
// screen whatever the zoom).
function getLateralExtent(annotation, meterByPx) {
  let scaled = 0;
  let screen = 0;
  const hasScale = meterByPx > 0;
  const width = Number(annotation.strokeWidth) || 0;
  const isCm = annotation.strokeWidthUnit === "CM" && hasScale;
  if (annotation.type === COMPONENT_ITEM_TYPE_STRIP) {
    if (isCm) scaled = (width * 0.01) / meterByPx;
    else screen = width || STRIP_DEFAULT_WIDTH_PX;
  } else if (isCm) scaled = (width * 0.01) / meterByPx / 2;
  else screen = width / 2;

  const offsetLine = getAnnotationOffsetLineConfig(annotation);
  if (offsetLine.enabled) {
    const pageScale = getCotePageScale(annotation);
    // real-world cm through the base map scale, page pt otherwise
    const pxPerUnit =
      offsetLine.offsetUnit === "CM" && hasScale ? 0.01 / meterByPx : pageScale;
    const textPx =
      offsetLine.labelSource === "NONE"
        ? 0
        : (OFFSET_LINE_TEXT_GAP_PT +
            offsetLine.fontSize +
            2 * OFFSET_LINE_TEXT_BOX_PADDING_Y_PT) *
          pageScale;
    scaled = Math.max(scaled, Math.abs(offsetLine.offset) * pxPerUnit + textPx);
  }
  return { scaled, screen };
}

// Schematic preview of a « Composant »: two drawings of the same geometry —
// a vertical segment drawn from bottom to top for a component drawn as a
// line, a square with a hole for a component drawn as a surface. Left = the
// SOURCE annotation (line, band on its side, or surface); right = the
// annotations the ENABLED items generate on it.
//
// The annotations are rendered by the nodes of the map editor
// (NodeAnnotationStatic), in the image px of the current base map: bands,
// dashes, offset lines and their labels come out exactly as on the plan, at
// one zoom — the one that fits the widest drawing in the view. PX widths stay
// in screen px, as on the plan.
//
// `source` = the draft annotation, `componentTemplate` = its template,
// `items` = see utils/getComponentItems, `baseMap` = the edited base map.
export default function SvgComponentPreview({
  source,
  componentTemplate,
  items,
  baseMap,
}) {
  // data

  const theme = useTheme();

  // helpers - base map scalars (stamped on the rows like useAnnotationsV2)

  const realMeterByPx = baseMap?.getMeterByPx?.();
  const hasScale = realMeterByPx > 0;
  const meterByPx = hasScale ? realMeterByPx : FALLBACK_METER_BY_PX;
  const imageSize = baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize;
  const imageLongSidePx = imageSize
    ? Math.max(imageSize.width, imageSize.height)
    : undefined;
  const pagePxPerPt = getPrintZonePxPerPt(baseMap?.getPrintZone?.());

  // helpers - annotations, resolved against their template

  const { sourceAnnotation, childAnnotations, imagePxByScreenPx } =
    useMemo(() => {
      const stamp = { imageLongSidePx, pagePxPerPt, showLabel: false };
      const sourceOrientation = source?.stripOrientation === -1 ? -1 : 1;

      const resolve = (row, template) => {
        const templateProps = getAnnotationTemplateProps(template);
        return {
          ...getAnnotationPropsFromAnnotationTemplateProps(row, templateProps),
          annotationTemplateProps: templateProps,
          ...stamp,
        };
      };

      const rawSource = resolve(
        {
          ...(source ?? {}),
          id: "component-preview-source",
          stripOrientation: sourceOrientation,
        },
        componentTemplate
      );
      // same rows as applyComponentService, on the schematic geometry
      const isSurface = isPolygonComponentTemplate(componentTemplate);
      const unitById = isSurface ? SURFACE_UNIT_POINTS : LINE_UNIT_POINTS;
      const sourceGeometry = isSurface
        ? {
            type: "POLYGON",
            points: toRefs(["o0", "o1", "o2", "o3"]),
            cuts: [{ points: toRefs(["h0", "h1", "h2", "h3"]) }],
          }
        : { type: rawSource.type, points: toRefs(["p0", "p1"]) };
      const specs = getComponentChildSpecs({ source: sourceGeometry, items });
      const rawChildren = specs.map((spec) => {
        let strip = {};
        if (spec.type === COMPONENT_ITEM_TYPE_STRIP) {
          const side = spec.ring
            ? getWindingSign(spec.points, unitById) *
              (spec.ring === "HOLE" ? -1 : 1)
            : sourceOrientation;
          strip = { stripOrientation: side * (spec.stripOrientation ?? 1) };
        }
        return {
          spec,
          annotation: resolve(
            {
              ...getNewAnnotationPropsFromAnnotationTemplate(spec.template),
              id: `component-preview-${spec.key}-${spec.part ?? "main"}`,
              type: spec.type,
              closeLine: spec.closeLine,
              ...strip,
            },
            spec.template
          ),
        };
      });

      // zoom (image px per screen px) fitting the widest drawing
      let scaled = 0;
      let screen = 0;
      for (const annotation of [
        rawSource,
        ...rawChildren.map((child) => child.annotation),
      ]) {
        const extent = getLateralExtent(annotation, hasScale ? meterByPx : 0);
        scaled = Math.max(scaled, extent.scaled);
        screen = Math.max(screen, extent.screen);
      }
      // room left to the lateral content: around the segment of a line,
      // outside the square of a surface
      const viewWidthPx = isSurface ? SURFACE_VIEW_SIZE_PX : VIEW_WIDTH_PX;
      const freeHalfWidthPx = Math.max(
        ((viewWidthPx / 2) * (isSurface ? 1 - SURFACE_FILL_RATIO : 1)) /
          (1 + FIT_MARGIN) -
          screen,
        MIN_SCALED_HALF_WIDTH_PX
      );
      const k = scaled > 0 ? scaled / freeHalfWidthPx : 1;

      const halfExtent = isSurface
        ? (SURFACE_VIEW_SIZE_PX / 2) * SURFACE_FILL_RATIO * k
        : ((VIEW_HEIGHT_PX - 2 * SEGMENT_MARGIN_PX) / 2) * k;
      const toPoints = (refs) =>
        refs.map((ref) => ({
          id: `component-preview-${ref.id}`,
          x: unitById[ref.id].x * halfExtent,
          y: unitById[ref.id].y * halfExtent,
        }));

      // A PX band is sized against the camera zoom of the map editor
      // (NodeStripStatic): handed over in cm, at the zoom of the preview.
      const finalize = (annotation, geometry) => {
        const next = {
          ...annotation,
          points: toPoints(geometry.points),
          ...(geometry.cuts
            ? {
                cuts: geometry.cuts.map((cut) => ({
                  points: toPoints(cut.points),
                })),
              }
            : {}),
        };
        const isCm = annotation.strokeWidthUnit === "CM" && hasScale;
        if (annotation.type !== COMPONENT_ITEM_TYPE_STRIP || isCm) return next;
        const toCm = (px) => px * k * meterByPx * 100;
        return {
          ...next,
          strokeWidthUnit: "CM",
          strokeWidth: toCm(
            Number(annotation.strokeWidth) || STRIP_DEFAULT_WIDTH_PX
          ),
          dashLength: toCm(
            Number(annotation.dashLength) || STRIP_DASH_DEFAULTS.dashLength
          ),
          dashGap: toCm(
            Number(annotation.dashGap) || STRIP_DASH_DEFAULTS.dashGap
          ),
        };
      };

      const children = rawChildren.map(({ annotation, spec }) =>
        finalize(annotation, spec)
      );
      const ofType = (type) => children.filter((a) => a.type === type);
      return {
        sourceAnnotation: finalize(
          isSurface ? { ...rawSource, type: "POLYGON" } : rawSource,
          sourceGeometry
        ),
        // surfaces, then bands: the lines stay readable on top of them
        childAnnotations: [
          ...ofType(COMPONENT_ITEM_TYPE_POLYGON),
          ...ofType(COMPONENT_ITEM_TYPE_STRIP),
          ...children.filter(
            (a) =>
              a.type !== COMPONENT_ITEM_TYPE_POLYGON &&
              a.type !== COMPONENT_ITEM_TYPE_STRIP
          ),
        ],
        imagePxByScreenPx: k,
      };
    }, [
      source,
      componentTemplate,
      items,
      hasScale,
      meterByPx,
      imageLongSidePx,
      pagePxPerPt,
    ]);

  const isSurfaceView = isPolygonComponentTemplate(componentTemplate);
  const viewWidthPx = isSurfaceView ? SURFACE_VIEW_SIZE_PX : VIEW_WIDTH_PX;
  const viewHeightPx = isSurfaceView ? SURFACE_VIEW_SIZE_PX : VIEW_HEIGHT_PX;
  const viewWidth = viewWidthPx * imagePxByScreenPx;
  const viewHeight = viewHeightPx * imagePxByScreenPx;
  const viewBox = `${-viewWidth / 2} ${-viewHeight / 2} ${viewWidth} ${viewHeight}`;

  function renderView(annotations) {
    return (
      <svg
        width={viewWidthPx}
        height={viewHeightPx}
        viewBox={viewBox}
        style={{ display: "block", pointerEvents: "none", flexShrink: 0 }}
      >
        {annotations.map((annotation) => (
          <NodeAnnotationStatic
            key={annotation.id}
            annotation={annotation}
            selected={false}
            hovered={false}
            baseMapMeterByPx={meterByPx}
            forceHideLabel
          />
        ))}
      </svg>
    );
  }

  // render

  if (!componentTemplate) return null;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {renderView([sourceAnnotation])}
      <svg width="14" height="10" viewBox="0 0 14 10" style={{ flexShrink: 0 }}>
        <path
          d="M 1 5 H 13 m -3 -3 l 3 3 l -3 3"
          fill="none"
          stroke={theme.palette.text.disabled}
          strokeWidth="1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {renderView(childAnnotations)}
    </Box>
  );
}
