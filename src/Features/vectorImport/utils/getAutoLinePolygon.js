import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import getPolylineContourPoints from "Features/geometry/utils/getPolylineContourPoints";
import getStripePolygons from "Features/geometry/utils/getStripePolygons";

// Chords per arc of the footprint.
const ARC_SAMPLES = 16;

// Footprint (editor pixels) of a line of detectAutoLines: the band of a
// STRIP, the contour of a POLYLINE of the measured thickness. What flashes
// in green before the line is created. Returns { polygon, holes }: the outer
// ring and, for a closed band (« Contour auto »), the ring it leaves empty.
export function getAutoLineShape(line, meterByPx) {
  if (line.type === "STRIP") {
    const polygons = getStripePolygons(
      {
        type: "STRIP",
        points: line.points,
        strokeWidth: line.strokeWidthCm,
        strokeWidthUnit: "CM",
        stripOrientation: line.stripOrientation,
        closeLine: Boolean(line.closeLine),
      },
      meterByPx
    );
    const shape = polygons?.[0];
    return {
      polygon: shape?.points ?? [],
      holes: line.closeLine
        ? (shape?.cuts ?? []).map((cut) => cut.points).filter(Boolean)
        : [],
    };
  }
  return {
    polygon: getPolylineContourPoints(
      expandArcsInPath(line.points, ARC_SAMPLES, false),
      (line.strokeWidthCm * 0.01) / meterByPx
    ),
    holes: [],
  };
}

export default function getAutoLinePolygon(line, meterByPx) {
  return getAutoLineShape(line, meterByPx).polygon;
}
