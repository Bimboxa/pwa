import { hasPerVertexZOffsets } from "./getAnnotationQties";

// True when the annotation carries a surface (m²) worth displaying: surface
// types, mesh 3D annotations (their faces), and POLYLINEs with a lateral
// surface (height, revolution, per-vertex offsets of a slope wall).
export default function annotationHasSurfaceQty(annotation) {
  if (!annotation) return false;
  if (annotation.isMesh3d) return true;
  if (["RECTANGLE", "POLYGON", "STRIP"].includes(annotation.type)) return true;
  return (
    annotation.type === "POLYLINE" &&
    Boolean(
      annotation.height ||
      annotation.shape3D?.key === "REVOLUTION" ||
      hasPerVertexZOffsets(annotation)
    )
  );
}
