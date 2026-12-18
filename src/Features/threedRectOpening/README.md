# threedRectOpening — « Ouverture rectangulaire » (3D)

Command `RECT_OPENING` (`commandsToolbar/commands/rectOpening/`, 3D editor,
Dessin module, « Soustraction / Évidement » section, hotkey « O » in the 3D
editor — « O » is « Ouverture » (`CUT`) in 2D —, no selection needed): carves a rectangular opening, for good, out of every annotation it
goes through.

## The tool

The command arms `rectOpeningSlice` (its own slice, like the blank page
placement and « Révolution »: mutually exclusive with the 3D tool modes, the
2D draws and the other placements; it owns its letters while armed —
`canFireCommandHotkey`, `useRightPanelToolHotkeys`).

`components/RectOpeningOverlayThreed.jsx` (mounted by `MainThreedEditor`):

- **pointer move**: the point under the cursor is resolved like the first
  point of a 3D drawing (`computeSnapTarget`: vertex → edge → scan → ground
  grid node → the surface under the cursor). The opening is held there by its
  anchor (red dot) in the plane of the face detected under the cursor, and
  its box — the rectangle on the face, veiled, plus the edges going into the
  material — pulses in neon green over everything
  (`js/createRectOpeningPreview.js`, same green and 0.8 s pulse as a
  detection waiting for Espace);
- **L / H / P** then a value in metres (`1,2` or `1.2`) and Enter: width,
  height, depth. The value being typed shows in the drawing helper, whose
  fields can also be typed in directly. Another letter validates it too;
  Escape drops it;
- **R**: quarter turn in the plane (the width runs along the vertical);
- **N**: plane of the opening — Auto (the face under the cursor) → Z → X → Y
  of the user frame, the same row and key as the blank page placement
  (`RowNormalAxisToggle`);
- **A**: the point held by the cursor — centre, bottom left, bottom right,
  top right, top left, as seen by the viewer (`IconRectOpeningAnchor`: a
  rectangle with a red dot);
- **click** (no drag), **Space** or **Enter**: carves; the tool stays armed
  for the next opening. **Escape** leaves.

## Geometry (`utils/computeRectOpeningBox.js`, pure, node-tested)

- `n`: the plane normal, turned towards the viewer; the depth goes the other
  way, into the material.
- `v`: the vertical projected on the plane (up the wall, up the slope); on a
  flat plane, the top of the plan as read in 2D (the opposite of the user Y
  axis, so the user X axis is to the right). `u = v × n` is the viewer's
  right.
- Width along `u`, height along `v` (swapped by R); the anchor offsets the
  rectangle from the cursor point.
- Depth: with the centre anchor the rectangle lies on the plane and the box
  goes `depth` into the material. With a corner anchor the cursor holds the
  **middle of the depth edge** of that corner — half the depth in front of
  the point, half behind (`depthCentered`).

## Carve (`services/carveRectOpeningService.js`)

No cutter annotation, no relation: the boolean of « Soustraire
définitivement » (`buildBakedSubtractionMesh`, which takes the box through
its `cutterObjects` option) is run once per host, and the hosts are written
in one go with `commitAnnotationIntersections` (one write per table, ONE undo
step). A host becomes — or stays — an `isMesh3d` annotation; « Réinitialiser »
brings a converted one back.

- Hosts: every displayed annotation whose bounding box meets the box and that
  the permanent subtraction can freeze (`isAnnotationSubtractionBakeable`):
  extrusions, meshes, revolutions, inline-extrusion sheets… A closed volume
  is dug (blind hole, or through when the depth reaches the other side); an
  open surface (flat polygon, sheet wall, lathe shell, « Fosse ») gets a
  hole.
- Left out: openings and mesh cells, base map annotations, and the hosts
  carrying glued openings (doors / windows — reported in the toast).
- The cutter starts `FRONT_MARGIN_M` (1 cm) in front of the opening plane,
  on the viewer's side, so that no face of the box lies exactly on the host
  face. On a flat face that margin only crosses air; the preview shows the
  nominal box. No margin for a box centred in depth (corner anchor).

## Tests

`node --test src/Features/threedRectOpening/utils/computeRectOpeningBox.test.mjs`

`node src/Features/threedRectOpening/services/carveRectOpeningService.test.mjs`
(esbuild harness: a block and a flat sheet built by the real 3D builders,
carved by the box)
