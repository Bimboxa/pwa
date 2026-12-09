// Dessin module (2D and 3D editors): is the content of the OTHER displayed
// base maps (image + annotations) greyed, so the active base map stands
// out? Bottom bar toggle (ButtonToggleOtherBaseMapsGreyed,
// viewers.otherBaseMapsGreyed); always false outside the Dessin module.
export const selectIsDessinModule = (s) =>
  s.viewers.selectedViewerKey === "MAP";

export const selectOtherBaseMapsGreyed = (s) =>
  selectIsDessinModule(s) && Boolean(s.viewers.otherBaseMapsGreyed);
