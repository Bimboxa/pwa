// Nomenclatures drawn on a base map (see ../README.md).
//
// A nomenclature is a TABLE annotation carrying `nomenclature`:
//
//   annotation.nomenclature = {
//     // one entry per row filled by « Ajouter un item »
//     items: [{ rowId, key }],
//   }
//
// `key` names what the row describes: `T:<annotationTemplateId>` (every
// annotation of that template shares the row, hence the number), or
// `A:<annotationId>` for an annotation without template.
// Columns are read by POSITION: the first one is the item number, the second
// one the designation (name of the annotation template). The other columns
// are free (table editor).
//
// An item is a LABEL annotation (same inline targetPoint / labelPoint
// storage, so the whole LABEL drag pipeline applies) carrying:
//
//   isNomenclatureItem: true,
//   nomenclatureId,        // the TABLE annotation
//   nomenclatureRowId,     // its row
//   targetAnnotationId,    // the annotation pointed at
//   pointerStyle,          // "ARROW" | "DOT"
//   label,                 // the number at creation (fallback of the display)

// mapEditor.enabledDrawingMode value of « Ajouter un item » armed from the
// commands toolbar.
export const NOMENCLATURE_ITEM_MODE = "NOMENCLATURE_ITEM";

export const NOMENCLATURE_NUMBER_COLUMN_INDEX = 0;
export const NOMENCLATURE_LABEL_COLUMN_INDEX = 1;

export const POINTER_STYLE_ARROW = "ARROW";
export const POINTER_STYLE_DOT = "DOT";
export const DEFAULT_POINTER_STYLE = POINTER_STYLE_ARROW;
export const POINTER_STYLE_OPTIONS = [
  { key: POINTER_STYLE_ARROW, label: "Flèche" },
  { key: POINTER_STYLE_DOT, label: "Point" },
];

// Sizes of an item, in PAGE POINTS of the print zone (like the table).
export const ITEM_FONT_SIZE = 8;
// radius of the disc for a number of 1 or 2 characters, then per extra one
export const ITEM_RADIUS = 7;
export const ITEM_RADIUS_PER_EXTRA_CHAR = 2.2;
export const ITEM_STROKE_WIDTH = 0.6;
// horizontal part of the leader, from the disc to the break point
export const ITEM_STUB_LENGTH = 10;
export const ITEM_ARROW_LENGTH = 6;
export const ITEM_ARROW_HALF_WIDTH = 1.8;
export const ITEM_DOT_RADIUS = 1.6;

export const ITEM_COLOR = "#000000";
export const ITEM_SELECTION_COLOR = "#2196f3";

// Hover of the annotation the next item will point at (same neon green as
// the brush).
export const TARGET_HOVER_COLOR = "#76ff03";

// Axis snap of a disc on the other discs, in screen px.
export const AXIS_SNAP_SCREEN_PX = 8;
export const AXIS_SNAP_COLOR = "#e91e63";

// Annotation types an item never points at (texts, tables, measures…).
export const NON_TARGET_TYPES = [
  "LABEL",
  "FREE_TEXT",
  "TABLE",
  "TEXT",
  "COTE",
  "RULER",
  "PHOTO",
];
