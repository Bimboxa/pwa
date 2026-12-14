// A polygon the 2D brushes can pinch a part of: a displayed flat POLYGON of
// the plan (no 3D mesh, no projection of another base map, no maille, not
// stacked under another layer).
export default function isVisibleFlatPolygon(annotation) {
  return (
    annotation?.type === "POLYGON" &&
    !annotation.hidden &&
    !annotation.isMesh3d &&
    !annotation.isForeignFootprint &&
    !annotation.isMeshCell &&
    !annotation._layerStacked
  );
}
