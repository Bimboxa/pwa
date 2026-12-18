# annotationIntersection — « Intersection » (3D)

Command `INTERSECT` (`commandsToolbar/commands/intersect/`, 3D editor,
« Coupes » section, no hotkey): with two or more annotations selected, each
one gets — as **edges of its mesh** — the curve along which its surface goes
through the surface of the other selected ones.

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
- An annotation whose faces cannot be edited (revolution, swept profile,
  shell… — what `isAnnotationConvertibleToMesh3d` refuses) still takes part
  as a surface the others are crossed by (read from the triangles of its 3D
  object), but is left untouched and reported in the toast. « Soustraire
  définitivement » or « Couper » turn such a shape into a mesh first.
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
