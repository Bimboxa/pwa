// « Crayon » (Pencil, hotkey D — 2D and 3D editors): a templateless POLYLINE
// draft flagged `isPencil`. It is drawn like a line, and the commit decides
// what it becomes: a templateless line, or a templateless surface when
// closed. On a surface: inner lines of that surface in 2D
// (useHandlePencilCommit), an edge of that annotation's mesh in 3D — its
// face in two, still one annotation (threedDrawing
// useDrawingPointerHandlers.commitPencil).

export const PENCIL_LABEL = "Crayon";

// Drawing shape whose pipeline (snaps, closing, tools) the pencil rides.
export const PENCIL_DRAWING_SHAPE = "POLYLINE";

// Key of the per-template session maps (selectedToolKeyByTemplateId,
// draftPropsByTemplateId) of the pencil draft: its own last-used tool and
// style, apart from the « Ligne » ones.
export const PENCIL_SESSION_KEY = "DRAW:PENCIL";

// Tools of the pencil: the line tools, without the bands (STRIP), the brush
// and the raster vectorization tools.
export const PENCIL_TOOL_KEYS = [
  "POLYLINE_CLICK",
  "POLYLINE_SEGMENT",
  "POLYLINE_RECTANGLE",
  "POLYLINE_CIRCLE",
  "POLYLINE_CIRCLE_RADIUS",
  "POLYLINE_ARC",
];

export function isPencilDraft(draft) {
  return Boolean(draft?.isPencil);
}

export function filterPencilTools(tools) {
  return (tools ?? []).filter((tool) => PENCIL_TOOL_KEYS.includes(tool.key));
}

// Tools offered for a draft: the pencil subset for a pencil draft, the list
// as is otherwise.
export function filterToolsForDraft(tools, draft) {
  return isPencilDraft(draft) ? filterPencilTools(tools) : tools;
}
