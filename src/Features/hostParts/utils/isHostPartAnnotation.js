import { HOST_PART_AUTO_GEN_KIND } from "../constants/hostPartConstants.js";

// True for an annotation painted on a part of a host with the 2D brush: a
// derived row, its geometry follows the host and is never edited directly.
export default function isHostPartAnnotation(annotation) {
  return (
    Boolean(annotation?.autoCreatedFrom) &&
    annotation?.autoGenKind === HOST_PART_AUTO_GEN_KIND &&
    Boolean(annotation?.hostPart)
  );
}
