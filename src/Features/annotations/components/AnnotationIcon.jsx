import MarkerIcon from "Features/markers/components/MarkerIcon";
import PolylineIcon from "Features/polylines/components/PolylineIcon";
import PolygonIcon from "Features/polygons/components/PolygonIcon";
import RectangleIcon from "Features/rectangles/components/RectangleIcon";
import ImageAnnotationIcon from "Features/imageAnnotations/components/ImageAnnotationIcon";
import PointAnnotationIcon from "Features/pointAnnotations/components/PointAnnotationIcon";
import StripAnnotationIcon from "Features/stripAnnotations/components/StripAnnotationIcon";
import LabelAnnotationIcon from "Features/labels/components/LabelAnnotationIcon";
import DetailAnnotationIcon from "Features/annotations/components/DetailAnnotationIcon";
import FreeTextAnnotationIcon from "Features/annotations/components/FreeTextAnnotationIcon";
import TableAnnotationIcon from "Features/tableAnnotations/components/TableAnnotationIcon";

export default function AnnotationIcon({ spriteImage, annotation, size }) {
  switch (annotation?.type) {
    case "LABEL":
      return <LabelAnnotationIcon {...annotation} size={size} />;
    case "FREE_TEXT":
      return <FreeTextAnnotationIcon {...annotation} size={size} />;
    case "TABLE":
      return <TableAnnotationIcon size={size} />;
    case "DETAIL":
      return <DetailAnnotationIcon {...annotation} size={size} />;
    case "MARKER":
      return (
        <MarkerIcon {...annotation} spriteImage={spriteImage} size={size} />
      );
    case "POINT":
      return (
        <PointAnnotationIcon {...annotation} size={size} />
      );
    case "POLYLINE":
    case "CUT_LINE":
      return <PolylineIcon {...annotation} size={size} />;

    case "STRIP":
      return <StripAnnotationIcon {...annotation} size={size} />;

    case "LINEAR_LAYOUT":
      return <PolylineIcon {...annotation} size={size} />;

    case "BASE_MAP_LINK":
      return <PolylineIcon {...annotation} size={size} />;

    case "POLYGON":
      return <PolygonIcon {...annotation} size={size} />;

    // DISC: a filled circle in the fill colour (same chip as a POINT).
    case "DISC":
      return (
        <PointAnnotationIcon
          fillColor={annotation.fillColor}
          variant="CIRCLE"
          size={size}
        />
      );

    case "RECTANGLE":
      return <RectangleIcon {...annotation} size={size} />;

    case "IMAGE":
      return <ImageAnnotationIcon {...annotation} size={size} />;

    default:
      return <div>-</div>;
  }
}
