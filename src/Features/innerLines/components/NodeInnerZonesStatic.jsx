import {
  INNER_ZONE_PART_TYPE,
  getInnerZonePartId,
} from "../utils/innerZonePartIds";

const SELECTED_COLOR = "#2196f3";

// Click targets of the inner zones of the SELECTED POLYGON (child of
// NodePolylineStatic): one filled path per zone
// (`{id}::INNER_ZONE::{key}`), with the hover / selection feedback.
//
// Painted right above the main fill: the strokes, the openings, the inner
// lines and the vertices come later and stay clickable over a zone.
//
// zones: computeInnerLineZones output (pixels).
export default function NodeInnerZonesStatic({
  annotation,
  zones,
  selectedPartId,
  hoveredPartId,
  onHoverPart,
  getPartCursor,
}) {
  // data

  const annotationId = annotation?.id;

  // render

  if (!zones?.length) return null;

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
