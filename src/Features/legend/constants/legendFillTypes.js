// Fill types (textures) of a legend style — the style a business object
// (quantity…) carries to recolor its annotations when its listing is the
// active legend (viewers.legendListingId).
//
// SOLID / HATCHING / HATCHING_LEFT are the annotation fill types; the GRID_*
// ones are legend-only textures: a regular grid of "+", "-" or "*" marks.
export const LEGEND_FILL_TYPE = {
  SOLID: "SOLID",
  HATCHING: "HATCHING",
  HATCHING_LEFT: "HATCHING_LEFT",
  GRID_PLUS: "GRID_PLUS",
  GRID_MINUS: "GRID_MINUS",
  GRID_STAR: "GRID_STAR",
};

export const DEFAULT_LEGEND_FILL_TYPE = LEGEND_FILL_TYPE.SOLID;

export const LEGEND_FILL_TYPES = [
  { value: LEGEND_FILL_TYPE.SOLID, title: "Plein" },
  { value: LEGEND_FILL_TYPE.HATCHING, title: "Hachures droite" },
  { value: LEGEND_FILL_TYPE.HATCHING_LEFT, title: "Hachures gauche" },
  { value: LEGEND_FILL_TYPE.GRID_PLUS, title: "Grille de +" },
  { value: LEGEND_FILL_TYPE.GRID_MINUS, title: "Grille de −" },
  { value: LEGEND_FILL_TYPE.GRID_STAR, title: "Grille de ✱" },
];

const KNOWN = new Set(Object.values(LEGEND_FILL_TYPE));

export function normalizeLegendFillType(fillType) {
  return KNOWN.has(fillType) ? fillType : DEFAULT_LEGEND_FILL_TYPE;
}
