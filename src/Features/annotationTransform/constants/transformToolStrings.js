// Shared wording of the « Déplacer » / « Tourner » tools — same gesture, same
// texts in the 2D editor (annotationTransform) and the 3D one
// (threedAnnotationMove).

export const TRANSFORM_TOOL_LABELS = {
  EXTRUDE: "Extruder",
  MOVE_ANNOTATION: "Déplacer",
  ROTATE_ANNOTATION: "Tourner",
  ISOLATE_FACE: "Isoler une face",
  MERGE_FACES: "Fusionner des faces",
  INTERSECT: "Intersection",
};

// copyCount: the number of copies (the `*N` total of the buffer minus the
// original; the texts show the total) — armed (nothing grabbed yet): the
// buffer the next grab will pick up; carrying: the pending copies.
// repeat: « Recommencer à chaque clic » — copies: the grab survives each
// click; no copies: the moved annotations are grabbed again at the
// destination.
export function getMoveToolHint({
  carriedCount,
  copyCount = 0,
  repeat = false,
}) {
  if (carriedCount === 0) {
    if (copyCount > 0)
      return `Cliquez un point de l'annotation à copier (×${copyCount + 1} au total)`;
    return "Cliquez un point de l'annotation à déplacer";
  }
  if (copyCount > 0) {
    const base = `Cliquez la destination de la 1re copie (×${copyCount + 1} au total, l'originale reste en place)`;
    return repeat ? `${base} — recommence à chaque clic` : base;
  }
  if (repeat)
    return "Cliquez le point de destination — l'annotation reste saisie pour le déplacement suivant";
  return "Cliquez le point de destination";
}

// « Recommencer à chaque clic » / « Copier » rows of the move helper
// (SectionMoveRepeatOptions), 2D and 3D.
export const MOVE_REPEAT_LABEL = "Recommencer à chaque clic";
export const MOVE_REPEAT_HINT =
  "Après le clic, la saisie continue : une copie de plus par clic, ou l'annotation reste saisie à sa nouvelle place";
export const MOVE_COPY_BUTTON_LABEL = "Copier";
export const MOVE_COPY_BUTTON_HINT =
  "Une copie par clic (×2 au total, l'originale reste en place) — coche « Recommencer à chaque clic »";

export function getRotateToolHint({
  carriedCount,
  referenceSet,
  copyCount = 0,
  divide = false,
}) {
  if (carriedCount === 0)
    return "1/3 — Cliquez le centre de rotation : un point de l'annotation, ou n'importe où si les annotations à tourner sont sélectionnées";
  if (!referenceSet)
    return "2/3 — Cliquez un point pour fixer l'axe de référence";
  if (copyCount > 0 && divide)
    return `3/3 — Tournez ou tapez l'angle total à répartir (÷${copyCount + 1} : ${copyCount + 1} au total, l'originale comprise)`;
  if (copyCount > 0)
    return `3/3 — Tournez ou tapez l'angle de la 1re copie (×${copyCount + 1} au total, l'originale reste en place)`;
  return "3/3 — Tournez ou tapez l'angle, clic ou Entrée pour valider";
}

// Same keys in 2D (image axes) and 3D (user axes X / Y / Z of the gizmo).
// The typed distance / copies keys live in the « Distance - Copies
// multiples » card (SectionTypedConstraint). In 3D the arrow-key axis lock
// has its own card (SectionThreedAxisLockHelper).
export const MOVE_TOOL_SHORTCUTS = [
  { key: "⇧", label: "Déplacement orthogonal" },
  { key: "Esc", label: "Annuler la saisie / Quitter" },
];

export const MULTI_COPY_UNSUPPORTED_MESSAGE =
  "La copie multiple ne s'applique pas à un axe de révolution";
// « Déplacer » restricted to the selected points / segments / opening.
export const MULTI_COPY_POINTS_UNSUPPORTED_MESSAGE =
  "La copie multiple ne s'applique pas à une sélection de points";

// The typed angle / copies keys live in the « Angle - Copies multiples »
// card (SectionTypedConstraint).
export const ROTATE_TOOL_SHORTCUTS = [
  { key: "Entrée", label: "Valider la rotation" },
  { key: "Esc", label: "Annuler / Quitter" },
];

// « Direction de l'axe » of the 3D « Tourner » (helper card, `D` toggles).
export const ROTATE_AXIS_DIRECTION_TITLE = "Direction de l'axe";
export const ROTATE_AXIS_DIRECTION_LABELS = {
  Z: "Axe Z",
  NORMAL: "Normal au fond de plan",
};
export const ROTATE_AXIS_DIRECTION_HINT =
  "Sur un fond de plan non horizontal, tourner autour de l'axe Z fige l'annotation en maille 3D";
// Axis Z on a base map that is not horizontal, with an annotation that
// cannot be frozen into a mesh (3D object, block, opening, profile…).
export const ROTATE_AXIS_OFF_PLAN_REFUSED_MESSAGE =
  "Rotation autour de l'axe Z impossible pour cette annotation sur un fond de plan non horizontal — touche D pour tourner autour de la normale";

export const TRANSFORM_UNSUPPORTED_GRAB_MESSAGE =
  "Sélectionnez un point d'une annotation";

// Grab on an annotation whose type the tool does not transform (2D: see
// annotationTransform/utils/transform2dTypes).
export function getTransformUnsupportedTypeMessage(kind) {
  return kind === "ROTATE"
    ? "Ce type d'annotation ne peut pas être tourné ici"
    : "Ce type d'annotation ne peut pas être déplacé ici";
}

// ROTATE 1/3, free click (no annotation point) without a selection.
export const ROTATE_FREE_PIVOT_NO_SELECTION_MESSAGE =
  "Sélectionnez les annotations à tourner, ou cliquez un point de l'annotation";
