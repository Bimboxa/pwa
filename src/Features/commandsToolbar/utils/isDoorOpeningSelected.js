import isOpeningAnnotation, {
  getOpeningType,
} from "Features/annotations/utils/isOpeningAnnotation";

// A single selected DOOR opening: the 2D editor keeps « S » for its side flip
// (InteractionLayer's own "s" handler), so the command hotkeys on that letter
// yield to it.
export default function isDoorOpeningSelected(ctx) {
  return (
    isOpeningAnnotation(ctx.selectedAnnotation) &&
    getOpeningType(ctx.selectedAnnotation) === "DOOR"
  );
}
