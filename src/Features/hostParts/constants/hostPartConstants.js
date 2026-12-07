// « Parties » of a POLYGON host painted with the 2D brush (see ../README.md).
//
// A painted part is a regular annotation of the armed template, tagged
//
//   autoCreatedFrom: <host annotation id>,
//   autoGenKind: HOST_PART_AUTO_GEN_KIND,
//   hostPart: { kind: "ZONE", vertexIds, seed: [x, y], ring: [[x, y]] }
//           | { kind: "SEGMENT", source, startPointId, endPointId,
//               innerLineId?, a: [x, y], b: [x, y] }
//
// It SHARES the point refs of its host (contour vertices, opening vertices,
// inner points): moving a vertex of the host moves it with nothing to
// recompute. The coordinates kept in `hostPart` (normalized like db.points)
// are a SNAPSHOT of the part, only read by the sync to find the part again
// after a topology change (see utils/planHostPartsSync).
export const HOST_PART_AUTO_GEN_KIND = "PART_BRUSH";

export const HOST_PART_KIND_ZONE = "ZONE";
export const HOST_PART_KIND_SEGMENT = "SEGMENT";

export const HOST_PART_SOURCE_CONTOUR = "CONTOUR";
export const HOST_PART_SOURCE_CUT = "CUT";
export const HOST_PART_SOURCE_INNER_LINE = "INNER_LINE";

// mapEditor.templateBrushTargetMode: what a click of the 2D brush targets.
export const BRUSH_TARGET_ANNOTATION = "ANNOTATION";
export const BRUSH_TARGET_PART = "PART";

// mapEditor.templateBrushPartMode: what a click does on a part already
// painted with ANOTHER template — "ADD" (the new annotation is stacked on
// it) or "REPLACE" (it takes its place). The same template always toggles.
export const BRUSH_PART_MODE_ADD = "ADD";
export const BRUSH_PART_MODE_REPLACE = "REPLACE";

// Hover of the part under the brush.
export const HOST_PART_HOVER_COLOR = "#76ff03";
// Screen distance (px) under which a segment is pinched.
export const HOST_PART_SEGMENT_PICK_PX = 8;
