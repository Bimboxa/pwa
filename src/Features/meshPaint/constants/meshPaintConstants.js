// Leaf module (no imports): shared by the pure utils (node-testable), the
// services and the 3D layer of the « Pinceau » (MESH_BRUSH) tool.

// Drawing tool key of the « Pinceau » (3D: paints parts, db.meshPaints; 2D:
// template brush converting / duplicating clicked annotations, see
// hooks/useTemplateBrushClick). Distinct from the 2D "BRUSH" tool (raster
// mask → polygons), which the hidden 2D InteractionLayer still reacts to.
export const MESH_BRUSH_TOOL_KEY = "MESH_BRUSH";

// Drawing tool key of « 1ère personne » (3D editor only): the same brush,
// armed for a template, driven from the first-person walk — the part under
// the crosshair is painted with Space (see threedEditor/hooks/useWalkMode).
// Arming it enters the walk mode, leaving the walk mode disarms it.
export const WALK_BRUSH_TOOL_KEY = "WALK_BRUSH";

export const MESH_PAINT_PART_TYPES = {
  FACE: "FACE",
  EDGE: "EDGE",
};

// Part mode of the armed brush (mapEditor.meshBrushPartMode): "AUTO" follows
// the template shape (Surface → FACE, Ligne → EDGE); "FACE" / "EDGE" force it.
export const MESH_BRUSH_PART_MODES = {
  AUTO: "AUTO",
  FACE: "FACE",
  EDGE: "EDGE",
};

export const MESH_PAINT_SYNC_STATES = {
  OK: "OK",
  ORPHAN: "ORPHAN",
};

// Read-time status of a listed paint (resolveMeshPaints).
export const MESH_PAINT_STATUS = {
  OK: "OK", // counted and rendered
  ORPHAN: "ORPHAN", // host face lost: listed, rendered dimmed, not counted
  CONFLICT: "CONFLICT", // same part painted twice (merge): loser, not counted
};

// --- matching (one template per facet side / edge) ---
export const MATCH_ANGLE_DEG = 1;
export const MATCH_PLANE_GAP_M = 0.003;
export const MATCH_MIN_OVERLAP_RATIO = 0.5;

// --- re-sync ---
// Stage 1: parallel planes / lines within this distance (absorbs the 10 mm
// anti-aliasing shrink of a host that just lost it, and the 1 mm z-fight
// lift baked in paints stored before the builders stopped lifting).
export const RESYNC_NEAR_M = 0.02;
// Stage 2: two far candidates closer than this ratio of their distances are
// ambiguous → no match (orphan).
export const RESYNC_AMBIGUITY_RATIO = 0.1;
// A re-synced geometry is written only when a vertex moved more than this.
export const RESYNC_WRITE_TOL_M = 0.002;
// Quantization of the host geometry hash (0.1 mm).
export const GEOM_HASH_QUANTUM_M = 1e-4;

// --- picking ---
// Plane-mode region angle: 0 breaks on float noise between truly coplanar
// triangles (cos(0) = 1).
export const BRUSH_FACE_ANGLE_DEG = 0.1;
// Pointer travel (px) beyond which a press is an orbit drag, not a click.
export const BRUSH_DRAG_PX = 4;
// Screen distance (px) of the edge pick.
export const BRUSH_EDGE_PICK_PX = 10;
// Displayed hosts above this many triangles never get a part index (it is
// built on the whole host at the first hover, and an imported GLB can carry
// far more than a drawn annotation): their edges are refused (TOO_DENSE),
// their facets are read from the hover region and only become annotations.
export const BRUSH_MAX_HOST_TRIANGLES = 200000;
// « Peindre toutes les faces / arêtes de l'annotation »: a host with more
// parts of the brush's type (facets, or smooth surfaces at the « Sélection
// de face » angle; edges, or the curves they chain into) than this is
// refused (TOO_MANY_PARTS) — one db.meshPaints row and one 3D object per
// part.
export const BRUSH_MAX_ALL_PARTS = 500;
// Collinear merge of edge pieces into one straight edge.
export const EDGE_COLLINEAR_DEG = 0.5;
// Inside / outside parity probe offset along the painted side's normal.
export const INSIDE_PROBE_M = 0.005;

// --- rendering ---
export const PAINT_FACE_LIFT_M = 0.001;
// Lift of the grid lines drawn over a painted curved face when « Afficher le
// maillage 3D » is on (buildPaintFacetEdges): above the front skin, as a
// factor of PAINT_FACE_LIFT_M.
export const PAINT_GRID_LIFT_FACTOR = 1.5;
export const PAINT_EDGE_WIDTH_PX = 4;
// First-person walk with the paint tool: the painted edges are drawn wider
// (the walker sees them from far and at grazing angles), and an edge aimed
// for removal keeps its colour — the « Retirer » preview is a grey casing
// of this total width drawn UNDER the paint instead of a line over it.
export const PAINT_EDGE_WALK_WIDTH_PX = 8;
export const PAINT_EDGE_WALK_REMOVE_CASING_WIDTH_PX = 14;
export const PAINT_FACE_RENDER_ORDER = 2;
export const PAINT_EDGE_RENDER_ORDER = 996;
