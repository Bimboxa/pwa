import { OFFSET_KINDS, OFFSET_REFUSALS } from "../constants/offsetConstants.js";

// Short French labels of the « Offset » command (cursor badge, toasters).

const REFUSAL_LABELS = {
  [OFFSET_REFUSALS.TOO_LARGE]: "Décalage trop grand",
  [OFFSET_REFUSALS.OUTSIDE]: "Décalage hors de la surface",
  NO_SCALE: "Fond de plan sans échelle",
  NO_INNER_LINE: "Aucune ligne intérieure créée",
  HOST_DELETED: "Annotation supprimée",
  READ_ONLY: "Lecture seule",
  NO_PLAN_ENCODING: "Décalage impossible sur cette arête",
};

export function getOffsetRefusalLabel(reason) {
  return REFUSAL_LABELS[reason] ?? "Décalage impossible";
}

const KIND_LABELS = {
  [OFFSET_KINDS.NEW_POLYLINE]: "Nouvelle ligne",
  [OFFSET_KINDS.INNER_LINE]: "Ligne intérieure",
  [OFFSET_KINDS.CONTOUR_REPLACE]: "Nouveau contour",
};

export function getOffsetKindLabel(kind) {
  return KIND_LABELS[kind] ?? "";
}
