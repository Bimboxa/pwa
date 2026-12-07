// Layout lines ("Calepinage") of a POLYGON annotation derived from the
// coupling rule its plugin declared on the template
// (`template.pluginCalepinage`, see sanitizePluginTemplatesSpec):
//
//   { lines: [{ axis: "x"|"y", spacingField, spacingUnit, label, color }] }
//
// One line of bars per entry: the bars run along the given axis of a local
// frame (the HOST annotation's "Repère local"), spaced by the value of one
// of the annotation's fields. A Krto layout line is the line CARRYING the
// bars (they are drawn orthogonal to it): it is the longest stretch inside
// the polygon of a line across the other axis.
//
// Pure, relative imports only: this file runs under node.

import { getLocalFrameAxes } from "./annotationLocalFrame.js";
import { PLUGIN_SPACING_UNIT_TO_CM } from "./sanitizePluginTemplatesSpec.js";

const SAMPLES = 9;

// Longest stretch of the line { x = c } (axis "x") or { y = c } (axis "y")
// inside the polygon, among a few lines across it. `points` in the local
// frame. Returns [from, to] or null.
function getCarryingLine(points, axis) {
  const along = axis === "x" ? "y" : "x";
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    min = Math.min(min, p[axis]);
    max = Math.max(max, p[axis]);
  }
  let best = null;
  for (let i = 0; i < SAMPLES; i++) {
    const c = min + ((i + 0.5) / SAMPLES) * (max - min);
    const hits = [];
    points.forEach((p, k) => {
      const q = points[(k + 1) % points.length];
      if ((p[axis] - c) * (q[axis] - c) >= 0) return;
      hits.push(
        p[along] + ((c - p[axis]) / (q[axis] - p[axis])) * (q[along] - p[along])
      );
    });
    hits.sort((a, b) => a - b);
    for (let h = 0; h + 1 < hits.length; h += 2) {
      const length = hits[h + 1] - hits[h];
      if (!best || length > best.length)
        best = { c, from: hits[h], to: hits[h + 1], length };
    }
  }
  if (!best || !(best.length > 0)) return null;
  const point = (t) => ({ [axis]: best.c, [along]: t });
  return [point(best.from), point(best.to)];
}

// Value of a field: the one typed, else the default the plugin declared.
function getFieldValue(key, { props, fields }) {
  const value = props?.[key];
  if (value !== undefined && value !== null && value !== "") return value;
  return fields?.find((f) => f.key === key)?.defaultValue ?? null;
}

// "{field key}" -> the value of that field ("" when empty).
function fillLabel(label, context) {
  if (!label) return "";
  return label
    .replace(/\{([^{}]+)\}/g, (_, key) => {
      const value = getFieldValue(key, context);
      return value === null ? "" : String(value).replace(".", ",");
    })
    .replace(/\s+/g, " ")
    .trim();
}

// `points`: contour of the annotation in base map PIXELS (y down);
// `angle`: of the local frame, degrees counter-clockwise on the plan.
// Returns [{ points: [a, b] (px), spacingCm, label, color }] — a line whose
// spacing field is empty (or not positive) is left out.
export default function computePluginCalepinageLines({
  rule,
  fields,
  props,
  angle,
  points,
}) {
  const contour = (points ?? []).filter(
    (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)
  );
  if (!rule?.lines?.length || contour.length < 3) return [];

  const { x: ex, y: ey } = getLocalFrameAxes(angle);
  const local = contour.map((p) => ({
    x: p.x * ex.x + p.y * ex.y,
    y: p.x * ey.x + p.y * ey.y,
  }));
  const toPlan = (p) => ({
    x: p.x * ex.x + p.y * ey.x,
    y: p.x * ex.y + p.y * ey.y,
  });

  const context = { props, fields };
  const lines = [];
  for (const line of rule.lines) {
    const spacing = Number(getFieldValue(line.spacingField, context));
    if (!Number.isFinite(spacing) || spacing <= 0) continue;
    // bars along x: their carrying line runs along y, i.e. is a { x = c }
    const carrying = getCarryingLine(local, line.axis);
    if (!carrying) continue;
    lines.push({
      points: carrying.map(toPlan),
      spacingCm:
        Math.round(
          spacing * (PLUGIN_SPACING_UNIT_TO_CM[line.spacingUnit] ?? 1) * 100
        ) / 100,
      label: fillLabel(line.label, context),
      color: line.color ?? null,
    });
  }
  return lines;
}
