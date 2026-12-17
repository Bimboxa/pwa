import { isSurfaceCutDraft } from "Features/surfaceCut/utils/surfaceCutTools";

// Hover « Ligne auto »: while a polyline / band is being drawn on a base map
// carrying vectors, the wall drawn by the vectors under the cursor flashes
// in green and Space creates it (hooks/useAutoLineHover).

// Hotkey toggling the switch of the drawing helper. A band tool shares S
// with « Inverser le sens de la bande »: the switch before the first point,
// the side once a point is placed (InteractionLayer).
export const AUTO_LINE_HOVER_HOTKEY = "S";

// Drawing modes of the tools drawing an open line.
export const AUTO_LINE_HOVER_MODES = [
  "POLYLINE_CLICK",
  "POLYLINE_SEGMENT",
  "POLYLINE_RECTANGLE",
  "POLYLINE_CIRCLE",
  "POLYLINE_CIRCLE_RADIUS",
  "POLYLINE_ARC",
  "SEGMENT",
  "STRIP",
  "STRIP_SEGMENT",
];

// True while the armed tool draws a wall-like annotation: a POLYLINE or a
// STRIP — not an opening nor a surface cut trace. The switch
// is offered, and the detection may run, only then (plus: the base map has
// displayed vectors).
export function selectAutoLineHoverOffered(state) {
  const mode = state.mapEditor.enabledDrawingMode;
  if (!AUTO_LINE_HOVER_MODES.includes(mode)) return false;
  const draft = state.annotations.newAnnotation;
  if (draft?.type !== "POLYLINE" && draft?.type !== "STRIP") return false;
  if (draft.isOpening || draft.drawingShape === "OPENING") return false;
  return !isSurfaceCutDraft(draft);
}

// The line of `entries` ([{ line, polygon, bbox, tolerance }]) under `point`
// — inside its footprint, or within its tolerance (reach) of it; the nearest wins,
// the longest at equal distance (entries are sorted longest first).
export function pickAutoLineEntry(entries, point) {
  let best = null;
  let bestDistance = Infinity;
  for (const entry of entries) {
    const { bbox, tolerance, polygon } = entry;
    if (
      point.x < bbox.minX - tolerance ||
      point.x > bbox.maxX + tolerance ||
      point.y < bbox.minY - tolerance ||
      point.y > bbox.maxY + tolerance
    )
      continue;
    let inside = false;
    let distance = Infinity;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i];
      const b = polygon[j];
      if (
        a.y > point.y !== b.y > point.y &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
      )
        inside = !inside;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSq = dx * dx + dy * dy;
      const t =
        lengthSq < 1e-12
          ? 0
          : Math.max(
              0,
              Math.min(
                1,
                ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq
              )
            );
      const d = Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
      if (d < distance) distance = d;
    }
    if (inside) distance = 0;
    if (distance > tolerance || distance >= bestDistance) continue;
    best = entry;
    bestDistance = distance;
    if (distance === 0) break;
  }
  return best;
}
