import { getNomenclatureAxisSnap } from "./nomenclatureItemGeometry";
import { isNomenclatureItem } from "./nomenclaturePredicates";

// Session state of the nomenclature items shared by the 2D editor
// (InteractionLayer: clicks, Escape, drag constraint) and the overlay
// drawing it (NomenclatureItemLayer). Module-level on purpose: these values
// change on every mouse move and only the overlay renders them.
//
//   guide: { center, snapX, snapY } | null
//     crosshair of the disc being placed / dragged (image px) and the discs
//     its axes are aligned on.

let guide = null;
const listeners = new Set();

const emit = () => listeners.forEach((listener) => listener());

export function subscribeNomenclatureGuide(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getNomenclatureGuide() {
  return guide;
}

export function setNomenclatureGuide(next) {
  if (guide === next) return;
  guide = next;
  emit();
}

// --- « Ajouter un item » armed: the click and Escape of the editor ---

let handlers = null;

// The overlay registers what a click / Escape does while it is mounted and
// armed. Returns the unregister function.
export function registerNomenclatureItemHandlers(next) {
  handlers = next;
  return () => {
    if (handlers === next) handlers = null;
  };
}

// Click of the editor while the mode is armed (anywhere on the plan).
export function fireNomenclatureItemClick() {
  handlers?.onClick?.();
}

// Escape while the mode is armed: true when a step was cancelled (the mode
// stays armed), false when there is nothing to cancel (the caller leaves the
// mode).
export function cancelNomenclatureItemStep() {
  return Boolean(handlers?.onCancel?.());
}

// --- drag of a disc: axis snap on the other discs ---

// Constraint of a LABEL_BOX drag of `item` (InteractionLayer hands it to
// handleAnnotationDragMove): maps the free delta onto the snapped one and
// publishes the crosshair. `tolerance`: image px. `getDisabled()`: true
// while the snap is bypassed (Shift).
export function createNomenclatureItemDragConstraint({
  item,
  annotations,
  tolerance,
  getDisabled,
}) {
  const candidates = (annotations ?? [])
    .filter((a) => isNomenclatureItem(a) && a.id !== item.id && a.labelPoint)
    .map((a) => a.labelPoint);
  const start = item.labelPoint;
  return (raw) => {
    const free = { x: start.x + raw.x, y: start.y + raw.y };
    const snap = getDisabled?.()
      ? { ...free, snapX: null, snapY: null }
      : getNomenclatureAxisSnap(free, candidates, tolerance);
    setNomenclatureGuide({
      center: { x: snap.x, y: snap.y },
      snapX: snap.snapX,
      snapY: snap.snapY,
    });
    return { x: snap.x - start.x, y: snap.y - start.y };
  };
}
