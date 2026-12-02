import { memo, useMemo } from "react";
import theme from "Styles/theme";

import { getAnnotationOwnLabel } from "Features/annotations/utils/getAnnotationLabelDisplay";
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";

import NodePolylineStatic from "./NodePolylineStatic";

// Offset zone ("zone décalée", Features/offsetZones) renderer.
//
// - not selected: only its frontiers — the outer contour and the holes — as
//   1 px red lines, with its name at the bottom-left corner. Nothing is
//   filled, so the annotations and the image under the zone stay clickable;
// - selected: the regular POLYGON node (fill + holes + vertices), so the
//   holes show and « Ouverture » (O) can cut new ones.

const LINE_WIDTH_PX = 1;
const LINE_WIDTH_HOVERED_PX = 2;
const HIT_WIDTH_PX = 12;
const LABEL_FONT_PX = 11;
const LABEL_PADDING_PX = 4;
const ARC_SAMPLES = 16;

const fontStyles = {
  fontFamily: theme.typography?.fontFamily ?? "Roboto, sans-serif",
};

const isFinitePt = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

function toRing(points) {
  const list = (points ?? []).filter(isFinitePt);
  const ring = list.some((p) => p.type === "circle")
    ? expandArcsInPath(list, ARC_SAMPLES, true)
    : list;
  return ring.filter(isFinitePt);
}

function ringToPath(ring) {
  if (ring.length < 2) return "";
  return `${ring.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ")} Z`;
}

function NodeOffsetZoneStatic(props) {
  const { annotation, selected, hovered, containerK, printMode } = props;

  // data

  const outer = useMemo(() => toRing(annotation?.points), [annotation?.points]);
  const holes = useMemo(
    () =>
      (annotation?.cuts ?? [])
        .map((cut) => toRing(cut?.points))
        .filter((ring) => ring.length >= 3),
    [annotation?.cuts]
  );

  const pathD = useMemo(
    () => [outer, ...holes].map(ringToPath).filter(Boolean).join(" "),
    [outer, holes]
  );

  // bottom-left corner of the bbox (image space, y down)
  const labelAnchor = useMemo(() => {
    if (outer.length === 0) return null;
    let minX = Infinity;
    let maxY = -Infinity;
    outer.forEach((p) => {
      if (p.x < minX) minX = p.x;
      if (p.y > maxY) maxY = p.y;
    });
    return { x: minX, y: maxY };
  }, [outer]);

  // helpers

  const label = getAnnotationOwnLabel(annotation);
  const counterScale = `scale(calc(1 / (var(--map-zoom, 1) * ${containerK || 1})))`;

  // render

  // A mask of the image: never printed.
  if (printMode) return null;

  if (selected) {
    return <NodePolylineStatic {...props} annotation={annotation} />;
  }

  if (outer.length < 3) return null;

  return (
    <g
      data-node-id={annotation.id}
      data-node-listing-id={annotation.listingId}
      data-node-type="ANNOTATION"
      data-annotation-type="POLYGON"
      data-offset-zone-outline="true"
    >
      <path
        d={pathD}
        fill="none"
        stroke="transparent"
        strokeWidth={HIT_WIDTH_PX}
        vectorEffect="non-scaling-stroke"
        pointerEvents="stroke"
        style={{ cursor: "pointer" }}
      />
      <path
        d={pathD}
        fill="none"
        stroke={OFFSET_ZONE_COLOR}
        strokeWidth={hovered ? LINE_WIDTH_HOVERED_PX : LINE_WIDTH_PX}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      {label && labelAnchor && (
        <g transform={`translate(${labelAnchor.x}, ${labelAnchor.y})`}>
          <g style={{ transform: counterScale }}>
            <text
              x={LABEL_PADDING_PX}
              y={-LABEL_PADDING_PX}
              fontSize={LABEL_FONT_PX}
              fontWeight={600}
              fill={OFFSET_ZONE_COLOR}
              stroke="#fff"
              strokeWidth={3}
              paintOrder="stroke"
              style={{ ...fontStyles, cursor: "pointer", userSelect: "none" }}
            >
              {label}
            </text>
          </g>
        </g>
      )}
    </g>
  );
}

export default memo(NodeOffsetZoneStatic);
