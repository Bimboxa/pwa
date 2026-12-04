import { REFERENCE_POINT_KIND_LABEL } from "../constants/referencePoints.js";

const OFFSET_EPSILON_M = 1e-3;

// Hover text of a reference point: "Point de repère — R1". `offset` (2D
// editor): signed distance of the point to the plane of the displayed base
// map, in metres — told when the mark is only a projection.
export default function getReferencePointTooltip(point, { offset } = {}) {
  const title = `${REFERENCE_POINT_KIND_LABEL} — ${point?.name ?? ""}`;
  if (!Number.isFinite(offset) || Math.abs(offset) < OFFSET_EPSILON_M) {
    return title;
  }
  const distance = Math.abs(offset).toFixed(2).replace(".", ",");
  return `${title} (projeté, à ${distance} m du plan)`;
}
