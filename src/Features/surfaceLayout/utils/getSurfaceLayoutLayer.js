// Render layer of a plate of a surface layout « avec recouvrement »: an
// integer such that two plates of a row that overlap never share one.
//
// Overlapping plates are exactly coplanar (they all lie on the facets of the
// host): drawn at the same depth they z-fight. The 3D renderer shifts the
// DEPTH of a plate by its layer (polygon offset, buildMesh3dAnnotationObject)
// — display only, the stored geometry stays on the host.
//
// In a row, a plate is `lx` wide on every parallel while the pitch is
// `lx / rMax`: two plates `d` apart overlap where the radius is below
// `rMax / d`, hence when `d < rMax / rMin`. `stack = ceil(rMax / rMin)`
// layers, taken in turn, tell them apart. On a closed turn the last plates
// meet the first ones: when the count is not a multiple of the stack they
// take layers of their own (like the closing shade of getSurfaceLayoutShade).
//
// The stack is capped (SURFACE_LAYOUT_MAX_STACK): next to a pole
// (rMin → 0) every plate of the row overlaps the others, and a deep depth
// shift would show the plates through the geometry in front of them.
//
// index: rank of the plate in its row (0-based); count: plates in the row;
// closed: the row closes on itself (full turn); rMin / rMax: radius range of
// the row. Pure, node-testable.
export const SURFACE_LAYOUT_MAX_STACK = 3;
// Highest layer getSurfaceLayoutLayer can return.
export const SURFACE_LAYOUT_MAX_LAYER = 2 * SURFACE_LAYOUT_MAX_STACK - 2;

const RATIO_EPS = 1e-6;

export function getSurfaceLayoutStack({ rMin, rMax }) {
  if (!(rMax > 0)) return 1;
  if (!(rMin > 0)) return SURFACE_LAYOUT_MAX_STACK;
  const stack = Math.ceil(rMax / rMin - RATIO_EPS);
  return Math.min(SURFACE_LAYOUT_MAX_STACK, Math.max(1, stack));
}

export default function getSurfaceLayoutLayer({
  index,
  count,
  closed,
  rMin,
  rMax,
}) {
  const stack = getSurfaceLayoutStack({ rMin, rMax });
  if (stack <= 1) return 0;
  if (!closed) return index % stack;
  if (count <= stack) return index;
  const rest = count % stack;
  // The `rest` last plates would repeat the layers of the first ones.
  if (index >= count - rest) return stack + (index - (count - rest));
  return index % stack;
}

// Layer of a plate at render time. Plates stored before the layers existed
// fall back on the parity of their column (enough when only direct
// neighbours overlap).
export function resolveSurfaceLayoutLayer(surfaceLayout) {
  if (!surfaceLayout?.overlap || surfaceLayout.planar) return 0;
  const { layer, col } = surfaceLayout;
  if (Number.isInteger(layer) && layer >= 0) {
    return Math.min(layer, SURFACE_LAYOUT_MAX_LAYER);
  }
  return Number.isInteger(col) ? ((col % 2) + 2) % 2 : 0;
}

// Polygon offset of a render layer (display only). One depth unit is about
// the rounding error of the depth interpolated over two coplanar triangles
// that do not share their vertices (each plate is triangulated on its own):
// a one-unit step between layers leaves triangle-shaped z-fighting patches.
// Layers are SURFACE_LAYOUT_DEPTH_STEP units apart, and the slope factor
// grows too (grazing views).
export const SURFACE_LAYOUT_DEPTH_STEP = 4;

export function getSurfaceLayoutDepthOffset(layer) {
  return { factor: -1 - layer, units: -1 - SURFACE_LAYOUT_DEPTH_STEP * layer };
}

// Offsets of what is drawn OVER the plates, whatever their layer: the
// Bordure of a plate, then the hover / selection overlays.
export const SURFACE_LAYOUT_BORDER_DEPTH_OFFSET = getSurfaceLayoutDepthOffset(
  SURFACE_LAYOUT_MAX_LAYER + 1
);
export const SURFACE_LAYOUT_OVERLAY_DEPTH_OFFSET = getSurfaceLayoutDepthOffset(
  SURFACE_LAYOUT_MAX_LAYER + 2
);
