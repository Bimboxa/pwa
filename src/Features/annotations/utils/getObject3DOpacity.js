// Global 3D opacity (0..1) of an OBJECT_3D annotation: the row's own
// `object3DOpacity` first, else the template's `opacity3D` (stamped on the
// resolved annotation by getAnnotationPropsFromAnnotationTemplateProps),
// else fully opaque.
export default function getObject3DOpacity(annotation) {
  const own = annotation?.object3DOpacity;
  const fromTemplate = annotation?.opacity3D;
  const value = Number.isFinite(own)
    ? own
    : Number.isFinite(fromTemplate)
      ? fromTemplate
      : 1;
  return Math.max(0, Math.min(1, value));
}
