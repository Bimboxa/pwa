import { ISOLATE_SEGMENT_REASONS } from "Features/isolateSegment/services/isolateSegmentService";

import { SEGMENT_BRUSH_REASONS } from "../services/brushLineRows";

// French toasters of the brush on a segment of a line (2D and 3D editors).
const LABELS = {
  [SEGMENT_BRUSH_REASONS.NOT_FOUND]:
    "Le segment survolé n'existe plus : survolez-le à nouveau",
  [SEGMENT_BRUSH_REASONS.TYPE]: "Gabarit incompatible avec cette annotation",
  [SEGMENT_BRUSH_REASONS.SAME_TEMPLATE]: "Cette ligne porte déjà ce gabarit",
  [SEGMENT_BRUSH_REASONS.DUPLICATE]:
    "Annotation non créée pour éviter un doublon : une annotation de ce gabarit existe déjà à cet endroit",
  [ISOLATE_SEGMENT_REASONS.MESH3D]:
    "Une annotation maillée ne peut pas être peinte par segment",
  [ISOLATE_SEGMENT_REASONS.SUBTRACTION]:
    "Segment non peint : cette annotation participe à une soustraction (peignez la ligne entière)",
};

export default function getSegmentBrushRefusalLabel(reason) {
  return LABELS[reason] ?? "Le pinceau n'a pas pu peindre ce segment";
}
