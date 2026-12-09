import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";

import { getTracePoint } from "./getBaseMapTrace";

// Pseudo annotations standing for the base map traces in the « Déplacer »
// tool of the annotations (Features/annotationTransform): one open POLYLINE
// per trace, in the pixel frame of the displayed base map, whose vertices
// are the two ends of the trace and its breakpoints. The tool snaps on them
// (vertices + along the segments), carries one like any polyline and, on the
// drop, moves the base map instead of db.points (`isBaseMapTrace`, see
// moveBaseMapTraceService). They are never stored nor drawn as annotations.

export const BASE_MAP_TRACE_ANNOTATION_PREFIX = "baseMapTrace::";

const EMPTY = [];

export default function getBaseMapTraceAnnotations({ traces, hostBaseMapId }) {
  // (the `ghost` entries — base maps switched off in the list — are no trace)
  const shown = (traces ?? EMPTY).filter((entry) => !entry.ghost);
  if (shown.length === 0) return EMPTY;
  return shown.map((entry) => {
    const id = `${BASE_MAP_TRACE_ANNOTATION_PREFIX}${entry.baseMap.id}`;
    const stops = [0, ...entry.breakpoints.map((bp) => bp.x), 1];
    return {
      id,
      type: "POLYLINE",
      isBaseMapTrace: true,
      traceBaseMap: entry.baseMap,
      trace: entry.trace,
      poseLocked: entry.poseLocked,
      baseMapId: hostBaseMapId,
      listingId: null,
      closeLine: false,
      strokeColor: OFFSET_ZONE_COLOR,
      strokeWidth: 2,
      strokeWidthUnit: "PX",
      points: stops.map((x, index) => ({
        id: `${id}::${index}`,
        type: "square",
        ...getTracePoint(entry.trace, x),
      })),
    };
  });
}
