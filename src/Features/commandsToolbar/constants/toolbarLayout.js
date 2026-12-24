// Display order of the unified commands toolbar — pure UI configuration,
// per module (getToolbarLayout): the editing modules share the DEFAULT
// sections, the BaseMaps module shows its two base map placement commands
// alone. The layout is written as NAMED SECTIONS ({ key, label, entries }),
// the labels feeding the « Commandes » dialog (DialogCommands); the
// toolbar renders the flat form (getToolbarLayout), sections separated by a
// divider. Entries of a section:
//   "COMMAND_KEY"                               one button (CommandSlot)
//   { type: "group", key, label, commandKeys }  split button: the last-used
//     command of the group as primary slot, the others in its menu.
// A command with `variants` (Ouverture, Coupe face…) is a split button on its
// own. Every command of the registry must appear in at least one layout, at
// most once per layout (asserted in dev by commands/index.js). The code stays
// one folder per command: a section / group only decides how the buttons are
// packed on screen.
//
// Sections, from the scene context to the quality tools: frame → base map →
// level planes → draw → line / strip / walls → lines in a surface → cuts → topological cuts → faces → create /
// modify from the selection → move / view of one annotation → quality.
// The registry order (commands/index.js) drives the hotkey resolution and is
// independent from this display order.

// editor grid: metric grid over the base map (2D editor) / endless ground
// grid of the user frame (3D editor), snap target — always the very first
// command of the toolbar — followed by the scale figure of the 3D editor
// (« Personnage », only when the configuration provides characters) and by
// the reference points of the scope (« Point de repère », snap targets too)
const GRID_SECTION = {
  key: "GRID",
  label: "Grille",
  entries: [
    "TOGGLE_GRID",
    "TOGGLE_SCALE_FIGURE",
    "TOGGLE_ELEVATION_VIEW",
    "TOGGLE_REFERENCE_POINTS",
    "PLACE_REFERENCE_POINT",
  ],
};

// user frame (3D editor): show / hide the axes — stands alone, always
// visible (never behind the last-used primary slot of the group) — then
// orient / reset (split button), then geolocate, on its own button too, then
// the local frame of the blocks (offered while a blocks base map is edited
// only)
const AXES_SECTION = {
  key: "AXES",
  label: "Repère",
  entries: [
    "TOGGLE_AXES",
    {
      type: "group",
      key: "AXES",
      label: "Repère",
      commandKeys: ["PLACE_AXES", "RESET_AXES"],
    },
    "GEOLOCATE_AXES",
    "BLOCK_LOCAL_FRAME",
  ],
};

// base map placement (3D editor), then the heart saving the base map and
// its annotations as a favorite (both editors — Features/baseMapFavorites)
const BASE_MAP_SECTION = {
  key: "BASE_MAP",
  label: "Fond de plan",
  entries: [
    "MOVE_BASE_MAP",
    "MOVE_BASE_MAP_NORMAL",
    "ROTATE_BASE_MAP",
    "SET_BASE_MAP_POINT_HEIGHT",
    "CREATE_BLANK_BASE_MAP",
    "FAVORITE_BASE_MAP",
  ],
};

// « Comparer les fonds de plan » (2D editor of the Dessin module,
// Features/baseMapsCompare): a slider line — vertical or horizontal —
// reveals the main base map on one side, the overlaid ones on the other.
const BASE_MAPS_COMPARE_SECTION = {
  key: "BASE_MAPS_COMPARE",
  label: "Comparer les fonds de plan",
  entries: ["COMPARE_BASE_MAPS_VERTICAL", "COMPARE_BASE_MAPS_HORIZONTAL"],
};

// Section marks ("traits de coupe", Features/baseMapLinks): drawn on a
// horizontal plan of the « Fonds de plan » and « Dessin » modules (2D and 3D
// editors), then « + fond de plan » creates / poses the vertical base map of
// the selected mark; « Localiser un trait de coupe » locates a mark on the
// vertical base map being displayed (2D editor), which poses it;
// « Afficher les traits de coupe » shows / hides the marks.
const SECTION_LINES_SECTION = {
  key: "SECTION_LINES",
  label: "Coupes / élévations",
  entries: [
    "DRAW_SECTION_LINE",
    "TOGGLE_SECTION_LINES",
    "LOCATE_SECTION_LINE",
    "CREATE_SECTION_BASE_MAP",
  ],
};

// Offset zones ("zones décalées", Features/offsetZones): polygons masking a
// part of the base map image, shifted along its normal in 3D.
const OFFSET_ZONES_SECTION = {
  key: "OFFSET_ZONES",
  label: "Zones décalées",
  entries: ["DRAW_OFFSET_ZONE", "TOGGLE_OFFSET_ZONES"],
};

// Anchor networks ("réseaux de points d'ancrage", Features/anchorNetworks):
// chains of anchor points carrying the annotation vertices lying on them —
// show / hide, draw, then the annotations of the networks (display option).
const ANCHOR_NETWORKS_SECTION = {
  key: "ANCHOR_NETWORKS",
  label: "Réseaux de points d'ancrage",
  entries: [
    "TOGGLE_ANCHOR_NETWORKS",
    "DRAW_ANCHOR_NETWORK",
    "MANAGE_ANCHOR_NETWORKS",
  ],
};

// Level planes ("plans de niveau", Features/levelPlanes): height references
// (surface / sous-face, possibly sloped) the walls are fitted to.
const LEVEL_PLANES_SECTION = {
  key: "LEVEL_PLANES",
  label: "Plans de niveau",
  entries: ["DRAW_LEVEL_PLANE", "MANAGE_LEVEL_PLANES", "TOGGLE_LEVEL_PLANES"],
};

// Nomenclatures (Features/annotationNomenclatures, 2D editor): a table
// listing numbered items, and the numbered discs pointing at the annotations
// — create a nomenclature, add an item, show / hide.
const NOMENCLATURES_SECTION = {
  key: "NOMENCLATURES",
  label: "Nomenclatures",
  entries: [
    "CREATE_NOMENCLATURE",
    "ADD_NOMENCLATURE_ITEM",
    "TOGGLE_NOMENCLATURES",
  ],
};

// « Nouveau gabarit » — head of the toolbar, glued to the templates popper
// toggle (no divider in between, see CommandsToolbar)
export const CREATE_ANNOTATION_TEMPLATE_KEY = "CREATE_ANNOTATION_TEMPLATE";
// « Nouvel objet » takes its place (and its N hotkey) in the business-objects
// modules: each command hides itself in the other's modules.
export const CREATE_BUSINESS_OBJECT_KEY = "CREATE_BUSINESS_OBJECT";
const TEMPLATES_SECTION = {
  key: "TEMPLATES",
  label: "Gabarits",
  entries: [CREATE_ANNOTATION_TEMPLATE_KEY, CREATE_BUSINESS_OBJECT_KEY],
};

const DEFAULT_SECTIONS = [
  TEMPLATES_SECTION,
  GRID_SECTION,
  AXES_SECTION,
  BASE_MAP_SECTION,
  BASE_MAPS_COMPARE_SECTION,
  SECTION_LINES_SECTION,
  OFFSET_ZONES_SECTION,
  ANCHOR_NETWORKS_SECTION,
  // level planes, right before the draw commands (« Crayon »)
  LEVEL_PLANES_SECTION,
  // « Dessin » — the templateless annotation types (the point-like types and
  // the measures packed as split buttons, point / cote as default slot),
  // then the revolution axis and its placement on a cut base map
  {
    key: "DRAW",
    label: "Dessin",
    entries: [
      // « Crayon » (D), « Extruder » (E) and « Offset » (W) side by side: the
      // SketchUp-like trio of the modelling keys
      "DRAW_PENCIL",
      "EXTRUDE",
      "OFFSET",
      "DRAW_POLYLINE",
      "DRAW_POLYGON",
      "DRAW_RECTANGLE",
      "DRAW_DISC",
      {
        type: "group",
        key: "DRAW_POINT_LIKE",
        label: "Point / Repère / Étiquette",
        commandKeys: ["DRAW_POINT", "DRAW_MARKER", "DRAW_LABEL"],
      },
      "DRAW_FREE_TEXT",
      "DRAW_TABLE",
      "DRAW_DETAIL",
      "DRAW_IMAGE",
      {
        type: "group",
        key: "DRAW_MEASURE",
        label: "Cote / Règle",
        commandKeys: ["DRAW_COTE", "DRAW_RULER"],
      },
      "REVOLUTION_AXIS",
      "PLACE_REVOLUTION_AXIS",
    ],
  },
  // nomenclatures, right after the draw commands (a nomenclature is a table)
  NOMENCLATURES_SECTION,
  // line / strip edition and walls — right after the draw commands, before
  // every selection-dependent section: with the irrelevant commands hidden,
  // the buttons before a slot come and go with the selected annotation type,
  // so placing these first keeps « ligne ↔ bande » at a stable position
  {
    key: "LINES_WALLS",
    label: "Ligne / bande / Murs",
    entries: [
      // « Basculer ligne ↔ bande » and « Inverser le sens » stand alone,
      // always visible on each side of the group (never behind its last-used
      // primary slot)
      "TOGGLE_STRIP_TYPE",
      {
        type: "group",
        key: "LINE_EDIT",
        label: "Ligne / bande",
        commandKeys: ["TOGGLE_CLOSE_LINE", "ANCHOR", "DETECT_SIMILAR_STRIPS"],
      },
      "FLIP_STRIP",
      // « Contours » stands alone, always visible next to the walls group
      "CONTOURS",
      {
        type: "group",
        key: "WALLS",
        label: "Murs",
        commandKeys: [
          "VECTORISE",
          "CLOSE_ENVELOPE",
          "CLOSE_WALL_FOOTPRINT",
          "AUTO_WALLS",
          "SLOPE_WALLS",
        ],
      },
    ],
  },
  // lines added inside the selected surface: iso height / inner lines in one
  // group, the guide line with the two slope actions (which write a guide
  // line) in another, the layout line alone
  {
    key: "SURFACE_LINES",
    label: "Lignes dans une surface",
    entries: [
      {
        type: "group",
        key: "POLYGON_LINES",
        label: "Lignes dans une surface",
        commandKeys: ["ADD_ISO_HEIGHT_LINE", "ADD_INNER_LINE"],
      },
      {
        type: "group",
        key: "GUIDE_LINES",
        label: "Ligne guide",
        commandKeys: ["ADD_GUIDE_LINE", "ADD_SLOPE", "AUTO_SLOPE"],
      },
      "ADD_LAYOUT_LINE",
    ],
  },
  // cuts: openings, segment cuts, surface / face cuts
  {
    key: "CUTS",
    label: "Coupes",
    entries: [
      "CUT",
      "SPLIT_POLYLINE_CLICK",
      "SPLIT_LINE",
      "ISOLATE_SEGMENT",
      "SURFACE_CUT",
      "FACE_CUT",
      "CUT_BY_ANNOTATION",
      "INTERSECT",
    ],
  },
  // topological cuts: subtraction, hollow out
  {
    key: "TOPO_CUTS",
    label: "Soustraction / Évidement",
    entries: [
      {
        type: "group",
        key: "SUBTRACT",
        label: "Soustraction",
        commandKeys: ["SUBTRACT", "SUBTRACT_FROM"],
      },
      "HOLLOW_OUT",
      "RECT_OPENING",
    ],
  },
  // faces (3D editor) + the profile sweep along a line (2D / 3D) + the
  // revolution of a profile around an axis (3D editor)
  {
    key: "FACES",
    label: "Faces / Extrusion",
    entries: [
      // « Extruder » sits next to « Crayon » in the « Dessin » section
      "EXTRUDE_ALONG_LINE",
      "REVOLVE",
      "ISOLATE_FACE",
      "MERGE_FACES",
    ],
  },
  // create / modify from the selected annotations
  {
    key: "SELECTION",
    label: "Créer / modifier depuis la sélection",
    entries: [
      "CHANGE_STYLE",
      "ANNOTATION_TO_TEMPLATE",
      "CLONE",
      "MERGE",
      // align / centre the selected annotations (PowerPoint-like)
      {
        type: "group",
        key: "ALIGN",
        label: "Aligner",
        commandKeys: [
          "ALIGN_LEFT",
          "ALIGN_CENTER_H",
          "ALIGN_RIGHT",
          "ALIGN_TOP",
          "ALIGN_MIDDLE",
          "ALIGN_BOTTOM",
        ],
      },
      "JOIN_ANNOTATIONS",
      "ADD_INTERSECTION_POINTS",
      "DRAW_BBOX_OUTLINE",
      "DILATE",
      "SPLIT_IN_SEGMENTS",
      "EXPLODE_COMPONENT",
      "SETTING_OUT",
      "CONVERT",
      "REENTRANT_ANGLES",
      "ASSIGN_BUSINESS_OBJECT",
    ],
  },
  // annotation groups of the scope (Features/annotationGroups): create a
  // group (the selected annotations can join it), manage the sorted list
  {
    key: "GROUPS",
    label: "Groupes",
    entries: ["ADD_ANNOTATION_GROUP", "MANAGE_ANNOTATION_GROUPS"],
  },
  // move / rotate one annotation + view toggles of the 2D editor
  {
    key: "MOVE_VIEW",
    label: "Déplacer / Affichage",
    entries: [
      "MOVE_ANNOTATION",
      "ROTATE_ANNOTATION",
      // session hide of annotations / mesh faces + its registry dropdown
      "HIDE_ANNOTATION",
      "WRAPPER_MODE",
      "TOGGLE_SEGMENT_COTES",
      "TOGGLE_SEGMENT_DRAG",
      "TOGGLE_ANGLES_LOCKED",
    ],
  },
  // quality: duplicates detection, cleanup (the deleted-annotations purge of
  // the scope + the geometry repair of the selected line / surface),
  // geometry simplification, arcs detection
  {
    key: "QUALITY",
    label: "Qualité",
    entries: [
      "DETECT_DUPLICATES",
      {
        type: "group",
        key: "CLEANUP",
        label: "Nettoyage",
        commandKeys: ["CLEAN", "REPAIR"],
      },
      "SIMPLIFY",
      "ARCIFY",
    ],
  },
  // automatic detection: « Ligne auto » and « Contour auto » (walls / outer
  // walls read from the vectors of the base map — both commands hide
  // themselves on a base map without vectors) next
  // to the AI « Détection auto » session on the selected listing (Dessin
  // module only — the command hides itself elsewhere)
  {
    key: "AI",
    label: "Détection automatique",
    entries: ["AUTO_LINE", "AUTO_OUTLINE", "AUTO_DETECTION"],
  },
];

// « Fonds de plan » module: the user frame group, the base map placement
// commands (same order as the default sections) and the section marks.
const BASE_MAPS_SECTIONS = [
  GRID_SECTION,
  AXES_SECTION,
  BASE_MAP_SECTION,
  SECTION_LINES_SECTION,
  OFFSET_ZONES_SECTION,
  // « Déplacer » carries the selected section mark or offset zone there;
  // « Ouverture » cuts a hole in the selected offset zone (2D editor)
  {
    key: "SECTION_LINES_MOVE",
    label: "Modifier",
    entries: ["MOVE_ANNOTATION", "CUT"],
  },
];

// « Maillage » module: the user frame group, the cut lines drawn to
// prepare the mailles (Features/threedCutLines), with « Déplacer » /
// « Tourner » carrying a cut line there, then the meshing tools (add a
// maille, mesh from the cut lines, number — Features/threedMesh).
const MESHES_TOOLS_SECTION = {
  key: "MESHES_TOOLS",
  label: "Mailles",
  entries: [
    "ADD_MESH",
    "CREATE_MESHES",
    "MERGE_ADJACENT_MESHES",
    "NUMBER_MESHES",
    "DELETE_ALL_MESHES",
  ],
};
const CUT_LINES_SECTION = {
  key: "CUT_LINES",
  label: "Lignes de coupe",
  entries: [
    "DRAW_CUT_LINE",
    "DRAW_CUT_SEGMENT",
    "DRAW_CUT_PLANE",
    "DRAW_CUT_ANGLE",
    "CUT_LINES_PROMPT_IA",
    "MOVE_ANNOTATION",
    "ROTATE_ANNOTATION",
  ],
};
// Measures drawn over the mailles (cote / ruler, snapping on the cut lines)
const MESHES_MEASURES_SECTION = {
  key: "MESHES_MEASURES",
  label: "Cotes / Règles",
  entries: ["DRAW_COTE", "DRAW_RULER"],
};
const MESHES_SECTIONS = [
  GRID_SECTION,
  AXES_SECTION,
  CUT_LINES_SECTION,
  MESHES_TOOLS_SECTION,
  MESHES_MEASURES_SECTION,
];

// « Infos » (Features/comments): the show / hide toggle of the infos bar
// (the infos are created from the bar's own buttons). The only section of
// the Infos module, and the last one of every other module — the command is
// shown there while the Infos module is enabled in the scope.
const COMMENTS_SECTION = {
  key: "COMMENTS",
  label: "Infos",
  entries: ["TOGGLE_COMMENTS_BAR"],
};
const COMMENTS_SECTIONS = [COMMENTS_SECTION];
DEFAULT_SECTIONS.push(COMMENTS_SECTION);
BASE_MAPS_SECTIONS.push(COMMENTS_SECTION);
MESHES_SECTIONS.push(COMMENTS_SECTION);

// Small screen mode of the toolbar (compact layout of a narrow window, see
// Features/layout/hooks/useAutoCompactLayout): whatever the module, only the
// move / rotate / hide commands of one annotation. Not a module layout — its
// commands all belong to the module layouts above.
export const SMALL_SCREEN_LAYOUT = [
  "MOVE_ANNOTATION",
  "ROTATE_ANNOTATION",
  "HIDE_ANNOTATION",
];

// Flat form rendered by the toolbar: the entries of every section, a
// { type: "divider" } between two sections.
function flattenSections(sections) {
  return sections.flatMap((section, index) =>
    index === 0 ? section.entries : [{ type: "divider" }, ...section.entries]
  );
}

// Command keys of a flat layout (strings + the groups' commandKeys), in
// display order.
export function getLayoutCommandKeys(layout) {
  return layout.flatMap((entry) => {
    if (typeof entry === "string") return [entry];
    if (entry?.type === "group") return entry.commandKeys;
    return [];
  });
}

export const TOOLBAR_SECTIONS = {
  DEFAULT: DEFAULT_SECTIONS,
  BASE_MAPS: BASE_MAPS_SECTIONS,
  MESHES: MESHES_SECTIONS,
  COMMENTS: COMMENTS_SECTIONS,
};

export const TOOLBAR_LAYOUTS = {
  DEFAULT: flattenSections(DEFAULT_SECTIONS),
  BASE_MAPS: flattenSections(BASE_MAPS_SECTIONS),
  MESHES: flattenSections(MESHES_SECTIONS),
  COMMENTS: flattenSections(COMMENTS_SECTIONS),
};

// Layout key of a module: the modules with their own sections, else DEFAULT.
function getLayoutKey(moduleKey) {
  if (moduleKey === "BASE_MAPS") return "BASE_MAPS";
  if (moduleKey === "MESHES") return "MESHES";
  if (moduleKey === "COMMENTS") return "COMMENTS";
  return "DEFAULT";
}

// Sections of a module's toolbar — also the list of the « Commandes » dialog
// for the module selected with its chips.
export function getToolbarSections(moduleKey) {
  return TOOLBAR_SECTIONS[getLayoutKey(moduleKey)];
}

export default function getToolbarLayout(moduleKey, { smallScreen } = {}) {
  if (smallScreen) return SMALL_SCREEN_LAYOUT;
  return TOOLBAR_LAYOUTS[getLayoutKey(moduleKey)];
}
