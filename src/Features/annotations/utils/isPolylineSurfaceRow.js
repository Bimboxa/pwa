// True when `annotation` is a POLYLINE row rendered as a SURFACE in 3D: the
// result of « Extruder le long d'une ligne » (`sweepSources`) or any polyline
// carrying inline profile lines (`profileLines`, swept along its path).
//
// Such a row is a mesh for the user: it may take a surface (POLYGON) template
// as well as a line one, but its `type` must stay POLYLINE — the sweep build
// reads the open path, a POLYGON row would lose it. Its colours follow a
// surface template through the colour channel mirror
// (getAnnotationPropsFromAnnotationTemplateProps).
//
// Pure: works on the raw DB row as well as on the resolved annotation. No
// imports (node-testable).
export default function isPolylineSurfaceRow(annotation) {
  if (annotation?.type !== "POLYLINE") return false;
  if (annotation.sweepSources) return true;
  return (
    Array.isArray(annotation.profileLines) && annotation.profileLines.length > 0
  );
}
