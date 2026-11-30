import createAnnotationObject3D from "Features/threedEditor/js/utilsAnnotationsManager/createAnnotationObject3D";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";

// Transient 3D object of an annotation with some per-point offsets replaced
// — the live preview of a height edit.
//
//   offsetsByPointId: { [pointId]: { offsetTop?, offsetBottom? } }  (meters)
//
// Built from the RESOLVED annotation of the scene
// (annotationsManager.getAnnotationSource): contour, cuts, inner points and
// embedded lines are all in pixel space already, so the preview is the same
// build as the real object (unlike a raw db row, whose inner points / cuts
// have no coordinates). The caller adds the result to the parent of the real
// object (the base map group) and disposes it.
export default function buildTransientOffsetMesh({
  editor,
  annotationId,
  offsetsByPointId,
}) {
  const sceneManager = editor?.sceneManager;
  const annotationsManager = sceneManager?.annotationsManager;
  const source = annotationsManager?.getAnnotationSource?.(annotationId);
  const baseMap = sceneManager?.imagesManager?.baseMapsMap?.[source?.baseMapId];
  const baseMapForRender = getBaseMapForRender(baseMap);
  if (!source || !baseMapForRender) return null;

  const patch = (refs) =>
    (refs || []).map((ref) => {
      const offsets = offsetsByPointId?.[ref?.id];
      return offsets ? { ...ref, ...offsets } : ref;
    });
  const patched = {
    ...source,
    points: patch(source.points),
    ...(source.cuts
      ? {
          cuts: source.cuts.map((cut) => ({
            ...cut,
            points: patch(cut.points),
          })),
        }
      : {}),
    ...(source.innerPoints ? { innerPoints: patch(source.innerPoints) } : {}),
  };

  return createAnnotationObject3D(patched, baseMapForRender, {
    ...(annotationsManager.getBuildOptions?.() ?? {}),
    gridEdgeThresholdDeg: annotationsManager.wireframeSettings?.thresholdDeg,
  });
}
