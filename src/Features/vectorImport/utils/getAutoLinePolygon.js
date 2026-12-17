import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import getPolylineContourPoints from "Features/geometry/utils/getPolylineContourPoints";
import getStripePolygons from "Features/geometry/utils/getStripePolygons";

// Chords per arc of the footprint.
const ARC_SAMPLES = 16;

// Footprint (ring, editor pixels) of a line of detectAutoLines: the band of
// a STRIP, the contour of a POLYLINE of the measured thickness. What flashes
// in green before the line is created.
export default function getAutoLinePolygon(line, meterByPx) {
  if (line.type === "STRIP") {
    const polygons = getStripePolygons(
      {
        type: "STRIP",
        points: line.points,
        strokeWidth: line.strokeWidthCm,
        strokeWidthUnit: "CM",
        stripOrientation: line.stripOrientation,
      },
      meterByPx
    );
    return polygons?.[0]?.points ?? [];
  }
  return getPolylineContourPoints(
    expandArcsInPath(line.points, ARC_SAMPLES, false),
    (line.strokeWidthCm * 0.01) / meterByPx
  );
}
