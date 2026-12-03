// Leaf module (no imports): shared by the pure utils (node-testable), the
// tool lists and the 3D layer of the « Calepinage surface » tool.

// Drawing tool key (RECTANGLE template, 3D editor only).
export const SURFACE_LAYOUT_TOOL_KEY = "SURFACE_LAYOUT";

export function isSurfaceLayoutDrawingMode(mode) {
  return mode === SURFACE_LAYOUT_TOOL_KEY;
}

// Pointer travel (px) beyond which a press is an orbit drag, not a click.
export const SURFACE_LAYOUT_DRAG_PX = 4;
// Screen distance (px) of the anchor snaps (corners, then lines).
export const SURFACE_LAYOUT_SNAP_VERTEX_PX = 12;
export const SURFACE_LAYOUT_SNAP_LINE_PX = 8;
// A scene vertex is a snap target when it lies on the host within this (m).
export const SURFACE_LAYOUT_ON_SURFACE_TOL_M = 0.02;
// A layout creating more plates than this is refused (one annotation each).
export const SURFACE_LAYOUT_MAX_PLATES = 1500;
// Stretch (« surface conservée ») above which the helper warns.
export const SURFACE_LAYOUT_STRETCH_WARNING = 0.05;
