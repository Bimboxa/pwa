# surfaceLayout — « Calepinage surface »

Lays rectangular plates over a curved surface in the 3D editor: with a
RECTANGLE annotation template armed (its `size`, in meters, is the plate),
hovering a surface of revolution previews the plate bent onto it and the
layout of the whole surface; a click creates every plate as an annotation
mesh.

Hosts:

- **surfaces of revolution** (shape3D `REVOLUTION` sheets — not the carved
  ones nor the « Solide » revolutions): chart-based layout, see Geometry;
- **planar facets** of any other annotation (a flat surface, a side of an
  extrusion, a face of an annotation mesh): `resolvePlanarHost` reads the
  connected coplanar region under the cursor from the displayed triangles
  (the « Pinceau » part index), `computePlanarLayout` clips a grid of
  `lx × ly` cells to it (contour and holes, `polygon-clipping`). The grid
  follows the natural axes of the plane, or the longest edge of the facet
  when it is skewed. No deformation: « Avec recouvrement » has no effect.

## Tool

- Drawing tool `SURFACE_LAYOUT` (`drawingTools.jsx`, 3D only, listed for the
  RECTANGLE drawing shape). Armed state: `selectIsSurfaceLayoutActive`.
- It rides `useTemplateFaceDrawBridge` (keeps `threedEditor.drawingMode.active`
  on) for the editor guards only; the pointer handling is its own
  (`useSurfaceLayoutPointerHandlers`, mounted by `SurfaceLayoutThreed`).
- Keys: **A** next anchor corner, **R** quarter turn (Lx / Ly swapped),
  **Esc** quit. Options in `mapEditorSlice`: `surfaceLayoutOverlap`,
  `surfaceLayoutCorner`, `surfaceLayoutRotated`.
- A click lays the whole surface, then disarms the tool. One undo step.

## Geometry

Everything is computed in the chart **(s, φ)** of the surface _as displayed_
(`createRevolutionChart`): `s` is the abscissa along the sampled profile, `φ`
the angle around the axis. The displayed lathe is a polyhedron of planar
trapezoid facets; `chart.pointAt` is bilinear in a facet, so a plate built
from it lies exactly on the host's facets — no offset, no gap. Coplanar
z-fighting is solved at render time only (polygon offset in
`buildMesh3dAnnotationObject`): every plate is drawn in front of its host,
and — « avec recouvrement » — two plates that overlap never share a render
`layer` (`getSurfaceLayoutLayer`), the offset growing with it.

Profiles of several revolutions sharing one axis and meeting end to end
(bowl + cone + cylinder) are chained into one meridian
(`buildRevolutionChain`): rows of plates run across the junctions.

`computeSurfaceLayout`:

- rows follow the parallels, `ly` high in arc length along the profile, from
  the anchor row to both ends (end rows are cut);
- **area-preserving** (default): a plate is a chart cell `Δφ × [s0, s1]` with
  `Δφ = lx · h / ∫ r ds`, so its area is exactly `lx × h`; its width follows
  the radius (`stretch = r / r̄ − 1`, reported per layout);
- **with overlap**: a plate keeps its true width `lx` at every abscissa; the
  pitch is `lx / r_max` of the row, so plates overlap where the surface
  narrows and nothing is left bare;
- all rows share the seam meridian of the anchor; the plate closing a turn is
  cut in both modes.

`buildPlateMesh` cuts a plate along the profile samples and the lattice
meridians: one planar face per facet.

## Storage

Each plate is one `isMesh3d` POLYGON annotation carrying the RECTANGLE
template (`commitSurfaceLayoutService`, batched through `useCreateAnnotation`
`siblingRows`). It belongs to the base map **selected in the editor** (and
its active layer) — not necessarily the host's: the mesh is expressed in that
base map's local frame. It carries:

```
surfaceLayout: {
  batchId, hostAnnotationIds, hostBaseMapId, row, col, isCut, overlap,
  lx, ly, areaM2, s0, s1, phi: [low0, high0, low1, high1],
  shade,          // display shade index (getSurfaceLayoutShade)
  layer,          // render layer (getSurfaceLayoutLayer), 0 without overlap
  sectionPlane,   // host base map plane, in the plate base map local frame
}
```

In 3D every plate is drawn in a lightness variation of its template colour
(`shade`): two neighbour plates never share one. Display only — the stored
`fillColor` stays the template's.

The layout is a **snapshot**: it is not recomputed when the host profile or
the chords-per-circle setting changes.

A layout always covers the full turn, even when the host is displayed as a
half-view; the plates on the removed half are hidden with it (vertical base
map half-view, through `sectionPlane`).

## Files

| File                                       | Role                                        |
| ------------------------------------------ | ------------------------------------------- |
| `utils/createRevolutionChart.js`           | chart of the displayed lathe (pure)         |
| `utils/buildRevolutionChain.js`            | chains profiles sharing an axis (pure)      |
| `utils/computeSurfaceLayout.js`            | rows and plates (pure)                      |
| `utils/computePlanarLayout.js`             | grid clipped to a planar facet (pure)       |
| `js/resolvePlanarHost.js`                  | planar facet under the cursor → plane frame |
| `utils/buildPlateMesh.js`                  | plate faces / outline on the facets (pure)  |
| `utils/getSurfaceLayoutPlateSize.js`       | Lx / Ly from the template (pure)            |
| `utils/getSurfaceLayoutLayer.js`           | render layer of overlapping plates (pure)   |
| `js/resolveRevolutionHost.js`              | host under the cursor → chart + frames      |
| `js/createSurfaceLayoutPicker.js`          | raycast + snaps (vertices, parallels, rows) |
| `js/buildSurfaceLayoutPreview.js`          | fluo anchor plate + outlines                |
| `services/commitSurfaceLayoutService.js`   | batch creation                              |
| `hooks/useSurfaceLayoutPointerHandlers.js` | hover, keys, click                          |
| `components/SectionSurfaceLayoutOptions`   | drawing helper options                      |

Tests: `node --test src/Features/surfaceLayout/utils/*.test.mjs`.
