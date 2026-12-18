# annotationIntersection — « Intersection » (3D)

Command `INTERSECT` (`commandsToolbar/commands/intersect/`, 3D editor,
« Coupes » section, no hotkey): with two or more annotations selected, each
one gets — as **edges of its mesh** — the curve along which its surface goes
through the surface of the other selected ones.

## The tool

The command arms a 3D tool mode (`threedEditor.intersectMode`, mutually
exclusive with the other ones, `selectActiveThreedTool` → `"INTERSECT"`) on
the annotations selected at that moment:

- the annotations turn **see-through** and the curve **pulses in neon
  green**, drawn over everything (`js/createIntersectionPreview.js`: cloned
  materials — they are shared between annotations —, a fat line in the
  transparent pass without depth test). Same green (`#00ff00`) and same
  smooth 0.8 s pulse as a detection waiting for Espace in the 2D editor. The scene is not clickable
  meanwhile; the camera is;
- the drawing helper (`components/SectionIntersectHelper.jsx`) tells what
  the preview found and holds the option « Transformer en mesh les objets 3D
  paramétriques (révolution, extrusion…) » (kept across runs). Toggling it
  works the preview out again;
- **Espace** writes everything in one go and leaves the tool (its badge in
  the helper is the `BadgeSpaceCommit` of the « Détection auto. » card,
  pulsing green while a curve is waiting); **Escape** leaves without writing.

`hooks/useIntersectMode.js` (mounted by `MainThreedEditor`) runs
`planAnnotationIntersections` (nothing written) and keeps the planned meshes
for `commitAnnotationIntersections`: every row patch and plan point is built
first, then ONE `bulkAdd` of the points and ONE transaction on the
annotations — the live queries fire once, not once per annotation. One undo
step.

The point of the command: once the curve is an edge, the part of a face lying
on each side of it is a face of its own. Click it (second click on the
annotation = face; the facets of a curved surface stay together up to the new
edge, see `annotationMesh3d/utils/getMesh3dSmoothSurfaces`) and press Suppr to
remove the intercepted part.

## Rules

- Every selected annotation is modified, and stays **one** annotation. A
  plain extrusion becomes an `isMesh3d` annotation (like under the
  « Crayon »; « Réinitialiser » brings it back). Nothing is cut apart,
  nothing is removed, no relation is written. One undo step.
- POLYGON / RECTANGLE / POLYLINE / STRIP, `isMesh3d` meshes included;
  openings and mesh cells excluded. The annotations may lie on different base
  maps.
- A **parametric** shape (revolution, swept profile, shell… — what
  `isAnnotationConvertibleToMesh3d` refuses) always takes part as a surface
  the others are crossed by (read from the triangles of its 3D object).
  Without the option it is left untouched; with « Transformer en mesh… » its
  3D object is frozen into a mesh (`readParametricMesh`:
  `convertObject3DToMesh3d` with the 8000-face cap of the permanent
  subtraction) and gets the curve like the others. `writeMesh3dService`'s
  patch drops `shape3D` and snapshots the original in `mesh3dSource`:
  « Réinitialiser » brings the parametric shape back. A revolution whose
  axis is not resolved, a shape beyond the cap or an open soup whose faces
  disagree is not converted.
- An annotation carrying openings or taking part in a live subtraction is
  left out altogether: its displayed solid is not the one built here.
- With more than two annotations, each one is crossed by all the others.

## Core (`utils/imprintMesh3dByIntersection.js`, pure)

No 3D boolean (three-bvh-csg works in float32 and the carved-soup conversion
merges coplanar triangles, which would erase the very edge we want). The
faces of a mesh are planar polygons, so the curve is exact, face by face:

1. For a host face F and a face G of the other mesh (bounding boxes
   touching, planes not parallel — 0.06° —, each face reaching both sides of
   the plane of the other): the common line of the two planes is clipped to
   F and to G in their 2D frames; the overlap is a segment of the curve.
   On F only what is strictly inside counts (a segment along an edge the
   host already has is left out); on G the boundary counts too, so an edge
   of the other mesh lying IN a host face is drawn on it (a volume standing
   on a slab leaves the outline of its base).
2. The segments of one host face are snapped on its boundary (1 mm), welded
   (0.2 mm), rid of the collinear leftovers of the seams between coplanar
   faces of the other mesh, and chained into paths: from the boundary (or a
   point an earlier path goes through) to the next such point; what is left
   loops inside the face.
3. Each path is drawn with `splitMesh3dFaceDetailed` (the « Crayon » split):
   the faces keep their index (mesh paints follow), the neighbours get the
   new vertices of a shared edge, a loop inside a face becomes a face and a
   hole. A path may end on another one: the passes go on while one lands.

Two faces lying on each other (parallel planes) give no curve: that is a
contact, the imprint of « Couper » (`annotationCut`).

## Limits

- A mesh stores no free edge: where the other surface **stops inside** a
  face, the curve is dropped back to the last boundary point of that face
  (`danglingCount`, reported in the toast).
- A curve cutting less than ~3 mm off the corner of a facet is not drawn on
  that facet (the « Crayon » split needs a point strictly inside the face).
- No self-intersection handling; faces are expected planar.

## Tests

`node --test src/Features/annotationIntersection/utils/imprintMesh3dByIntersection.test.mjs`

`node --test src/Features/annotationIntersection/services/intersectParametric.test.mjs`
(esbuild harness: a revolution built by the real 3D builder, frozen into a
mesh and crossed by a box)
