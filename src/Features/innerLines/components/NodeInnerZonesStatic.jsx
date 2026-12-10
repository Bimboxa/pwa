import getCotePageScale from "Features/annotations/utils/getCotePageScale";
import usePxSizing from "Features/mapEditorGeneric/hooks/usePxSizing";
import { formatHeightCutDelta } from "Features/heightCuts/constants/heightCutConstants";

import {
  INNER_ZONE_PART_TYPE,
  getInnerZonePartId,
} from "../utils/innerZonePartIds";

const SELECTED_COLOR = "#2196f3";
const LABEL_FONT_SIZE_PT = 14;
const LABEL_HALO_PT = 3;
const LINE_COLOR = "#000";
// Raised zones are shaded darker, lowered ones lighter (same tints as the
// height cuts).
const RAISED_TINT = { fill: "#000", opacity: 0.18 };
const LOWERED_TINT = { fill: "#fff", opacity: 0.3 };

// Inner zones of a POLYGON in the 2D editor (child of NodePolylineStatic).
//
// layer "INK": what belongs to the drawing — the tint of the zones moved as
// blocks and their delta label, sized in page points like the slope text. The
// lines between the zones are the inner lines, drawn by the parent.
// layer "HIT": the click targets of the SELECTED annotation — one filled path
// per zone (`{id}::INNER_ZONE::{key}`), with the hover / selection feedback.
// Painted right above the main fill: the strokes, the openings, the inner
// lines and the vertices come later and stay clickable over a zone.
//
// zones: computeInnerLineZones output (pixels).
export default function NodeInnerZonesStatic({
  layer,
  annotation,
  containerK,
  zones,
  selectedPartId,
  hoveredPartId,
  onHoverPart,
  getPartCursor,
}) {
  // data

  const annotationId = annotation?.id;
  const { unitScale: pageScale } = usePxSizing({
    pageScale: getCotePageScale(annotation),
    containerK,
  });

  // render

  if (!zones?.length) return null;

  if (layer === "HIT") {
    return (
      <g>
        {zones.map((zone) => {
          const partId = getInnerZonePartId(annotationId, zone.key);
          const isSelected = selectedPartId === partId;
          const isHovered = hoveredPartId === partId;
          return (
            <path
              key={partId}
              d={getZonePathD(zone)}
              fillRule="evenodd"
              fill={SELECTED_COLOR}
              fillOpacity={isSelected ? 0.3 : isHovered ? 0.15 : 0}
              stroke="none"
              style={{ cursor: getPartCursor?.(partId) ?? "pointer" }}
              data-part-id={partId}
              data-part-type={INNER_ZONE_PART_TYPE}
              data-node-id={annotationId}
              onMouseEnter={(e) => {
                e.stopPropagation();
                onHoverPart?.(partId);
              }}
              onMouseLeave={() => onHoverPart?.(null)}
            />
          );
        })}
      </g>
    );
  }

  const movedZones = zones.filter((zone) => zone.delta !== 0);
  if (!movedZones.length) return null;

  return (
    <g style={{ pointerEvents: "none" }}>
      {movedZones.map((zone) => {
        const tint = zone.delta > 0 ? RAISED_TINT : LOWERED_TINT;
        return (
          <path
            key={`tint-${zone.key}`}
            d={getZonePathD(zone)}
            fillRule="evenodd"
            fill={tint.fill}
            fillOpacity={tint.opacity}
            stroke="none"
          />
        );
      })}
      {movedZones
        .filter((zone) => zone.labelPoint)
        .map((zone) => (
          <g
            key={`label-${zone.key}`}
            transform={`translate(${zone.labelPoint.x}, ${zone.labelPoint.y})`}
          >
            <g transform={`scale(${pageScale})`}>
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={LABEL_FONT_SIZE_PT}
                fontFamily='"Roboto", "Helvetica", "Arial", sans-serif'
                fill={LINE_COLOR}
                style={{
                  userSelect: "none",
                  paintOrder: "stroke",
                  stroke: "white",
                  strokeWidth: LABEL_HALO_PT,
                  strokeLinejoin: "round",
                }}
              >
                {formatHeightCutDelta(zone.delta)}
              </text>
            </g>
          </g>
        ))}
    </g>
  );
}

function ringD(ring) {
  if (!ring?.length) return "";
  return `M ${ring.map((p) => `${p.x} ${p.y}`).join(" L ")} Z`;
}

// The zone once the openings are cut out (several pieces when an opening
// splits it).
function getZonePathD(zone) {
  return (zone.polygons || [])
    .flatMap((polygon) => [polygon.points, ...(polygon.holes || [])])
    .map(ringD)
    .join(" ");
}
