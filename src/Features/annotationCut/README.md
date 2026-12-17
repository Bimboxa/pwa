# annotationCut — « Couper » (3D)

Command `CUT_BY_ANNOTATION` (`commandsToolbar/commands/cutByAnnotation/`,
hotkey « C », 3D editor): the selected annotation — the **cutter** — cuts
every annotation displayed in the 3D scene that it intercepts.

## Rules

- **Planar cutter** (every triangle of its 3D object lies in one plane: a
  flat polygon, a sheet drawn in 3D, a single-segment sheet wall): it cuts
  like a blade limited to its footprint. A host is cut only when the plane
  goes **through** it, i.e. the whole section of the host by the plane lies
  inside the footprint (`utils/getPlaneCrossing.js`, 1 mm tolerance). The
  host then becomes two annotations, one on each side of the plane. A host
  the footprint stops inside is left alone and reported in the toast; a host
  the plane goes through away from the footprint (bounding boxes apart) is
  not concerned at all.
- **Open surface cutter** (not flat: a curved or multi-segment sheet wall,
  a swept sheet, an open mesh): a blade as well. A host is cut only when the
  surface goes **through** it — no part of the boundary of the surface runs
  strictly inside the host (`utils/getSurfaceCrossing.js`, 1 mm tolerance; a
  boundary lying flush on the skin of the host is fine). The host becomes
  two annotations, one on each side of the surface. The surface must be an
  orientable sheet that does not cross itself; faces wound the wrong way
  round are put back.
- **Volume cutter** (closed solid): each intercepted host becomes two
  annotations, the part inside the volume and the part outside.
- **Volume cutter that only touches a host** (a staircase standing against a
  wall — faces lying on each other, nothing going through): it leaves its
  **imprint**. The outline of the contact area becomes edges of the mesh of
  the host, which stays **one** annotation (an `isMesh3d` one: a plain
  extrusion is converted, like under the « Crayon »). See « Imprint » below.
- **Hosts** are the annotations the scene shows: the built objects of
  `AnnotationsManager` whose object chain is visible. Hiding an annotation,
  a listing or a base map before the command keeps it out of the cut.
  POLYGON / RECTANGLE / POLYLINE / STRIP only, openings and mesh cells
  excluded. A cut RECTANGLE becomes POLYGON meshes (`writeMesh3dService`
  drops its `bbox`).
- A host carrying openings, or taking part in a live subtraction (as host
  or as cutter), is skipped: the relation would point at one piece only.
- Each piece is an `isMesh3d` annotation: the larger one keeps the row (id,
  mesh paints), the other one is created with the same fields
  (`surfaceCut/utils/getSplitPieceProps`). The parametric fields of the host
  (inner lines and zones, height, shape) are frozen in the mesh, and
  `mesh3dSource` is dropped (no « Réinitialiser » on a piece).
- Each side of the cut is ONE annotation, even when it holds several
  islands.
- The cutter is left as it is. No relation is written: the cut is frozen in
  the geometry. The whole command is one undo step.

## Pipeline (`services/cutAnnotationsByAnnotationService.js`)

Same headless recipe as « Soustraire définitivement »
(`annotationMesh3d/services/bakeAnnotationSubtractionsService.js`):

1. Cutter built in its base map frame, merged to a world soup;
   `utils/getPlanarSoupPlane.js` tells a plane from the rest, then
   `isHollowSubtractionHost` an open surface from a volume.
2. Each host built without render-only tweaks, merged to a world soup, and
   rid of its zero-thickness membranes (`dropZeroThicknessMembranes`: the
   floor of an inner zone dug down to the bottom of its prism lies back to
   back on the bottom cap, which derails the booleans).
3. `utils/splitSolidByBrush.js` (three-bvh-csg): `INTERSECTION` +
   `SUBTRACTION` against the brush — the half-space box of the plane
   (`buildHalfSpaceGeometry`) or the cutter volume; the `HOLLOW_` variants
   for a sheet host (no cap faces). An open surface has no inside, so it
   goes through `utils/splitSolidBySurface.js` instead: the skin of the host
   is split along the surface (the two `HOLLOW_` booleans together), its
   connected components — the cut curve aside — are sorted by the side of
   the surface they leave the curve on, and each side is closed with the
   part of the surface inside the host (the cap, flipped for the + side).
   The surface reaches 1 cm past its boundary for that computation only, so
   that a boundary flush in a face of the host still splits it.
   Where the surface lies flush ON a face of the host (the riser of a
   stepped sheet against the side of a wall), that part of the skin goes to
   the piece the host is behind it (told by the two normals) and the surface
   gives no cap there: the skin already closes the piece. The cap is only
   what lies strictly inside the host (centre of each triangle, parity
   rays): the booleans sort the part of the surface lying in a face of the
   host, and its 1 cm margin with it, at random.
4. `weldSoupPositions` puts the vertices of the cut back on the plane and
   merges the float32 twins of the booleans (else the pieces never read as
   closed meshes).
5. Checks: both pieces above the minimal measure, a solid host's pieces add
   up to its volume and convert to closed meshes
   (`convertObject3DToMesh3d`, `carved`). Each piece is converted around its
   own centre (`convertPieceToMesh3d`): the 2D union of the coplanar
   triangles snaps on a grid sized on the largest coordinate, which tears
   shared vertices far from the origin of the base map.
6. Writes in one `withUndoGroup`: `writeMesh3dService` on the host, a new row
   from `buildMesh3dStorage`, `copyMeshPaintsForSplit`.

## Imprint (`utils/imprintMesh3dByContact.js`)

Two faces lying on each other are the worst case of a 3D boolean (which side
is a coplanar face on?): on a curved wall it left slivers at random
altitudes. The contact is worked out face by face instead, in the 2D frame
of each host face, on the face meshes of the host and of the cutter:

1. A cutter face lies on a host face when their normals agree to 5°
   (`CONTACT_MIN_DOT`) and for its part closer than 10 mm to the plane
   (`CONTACT_TOLERANCE_M`). Two meshes of a round shape seldom share their
   chords: where they differ the faces stand a few millimetres apart, at a
   small angle. A solid host is touched from outside only (the faces look at
   each other): a cutter face flush with a host face on the same side is a
   cutter sitting in the host, left to the boolean.
2. The union of those faces projected on the host plane, clipped to the host
   face (`polygon-clipping`), is the imprint — the edges between two cutter
   faces of one plane vanish.
3. Its outline is snapped (1 mm) on the vertices and edges of the host face,
   then drawn with `splitMesh3dFaceDetailed`: the faces keep their index
   (mesh paints follow), the neighbours get the new vertices of a shared
   edge. The host never moves.

The service takes that path for a host when the cutter is a volume whose
faces could be read (an `isMesh3d` annotation or a plain extrusion), the two
surfaces do not go through each other (`doMesh3dsCross`: no edge of one
pierces a face of the other more than 10 mm deep on each side) and there is
a contact. Otherwise the boolean runs as before.

## Tests

`node --test src/Features/annotationCut/utils/imprintMesh3dByContact.test.mjs`

`node --test src/Features/annotationCut/utils/annotationCut.test.mjs`
