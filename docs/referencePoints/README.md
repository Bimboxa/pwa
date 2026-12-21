# Reference points (« Points de repère »)

Named landmarks of a **scope** ("R1", "R2"…), stored in **absolute world
coordinates**. They do not belong to a base map: every editor shows them and
every tool can snap on them, so they help placing annotations and base maps
relative to one another.

Feature folder: `src/Features/referencePoints`.

## Data

Table `db.referencePoints` (Dexie v50):

```
{ id, projectId, scopeId, name, x, y, z, positionLocked }
```

- `x, y, z`: world coordinates, Three.js frame, metres, **Y up**.
- The UI shows **user coordinates** (Z up, same swap as the frame origin of
  the settings panel): `utils/referencePointUserCoords.js`.
- `positionLocked` (optional boolean): the point is a fixed landmark — its
  coordinates are not editable and dragging its mark moves the base map (see
  « Drag & drop »). Toggled by `IconButtonReferencePointLock` (selection
  toolbar + each row of the list menu).
- Shared table (no ownership guard), soft-deleted, undoable (`UNDO_TABLES`).
- Ships with the scope: `createKrtoZip` (`tablesWithScopeId`),
  `createProjectExportZip` (`PROJECT_TABLES`), `duplicateScopeService`;
  removed by `clearScopeDataService` and `deleteProjectLocalDataService`.
- Names: `getNextReferencePointName` = `R<max + 1>` over the names made of
  the prefix and digits only (a renamed point is ignored).

Display preference `referencePoints.visible` (Redux slice, localStorage key
`referencePoints`, on by default): off = the points are neither drawn nor
snappable. `useVisibleReferencePoints` is the list every renderer reads.

## Commands

Two commands (`commandsToolbar/commands`), 2D + 3D, side by side in the
« Grille » section of every toolbar layout:

- `TOGGLE_REFERENCE_POINTS` « Points de repère » (`toggleReferencePoints`):
  shows / hides the points (active = shown). Its drop-down arrow opens the
  list of the scope's points (click = select, lock = `positionLocked`,
  bin = delete).
- `PLACE_REFERENCE_POINT` « Ajouter un point de repère »
  (`placeReferencePoint`): arms the placement. Each click creates a point;
  the tool stays armed (Escape, or the button again, exits). Arming turns
  the display on.

Placement:

| Editor | Mechanism                                                                                                                                                                         | Where the point lands                                                                                                                                                                                                                                                                                                            |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2D     | drawing mode `REFERENCE_POINT`, a ONE_CLICK mode of `InteractionLayer` (its snaps / grid apply), routed by `MainMapEditorV3` to `useCommitReferencePoint2d` — no annotation draft | in the plane of the current base map (`getReferencePointWorldFromBaseMapPx`)                                                                                                                                                                                                                                                     |
| 3D     | `threedEditor.referencePointPlacementMode` (mutually exclusive with the other 3D tool modes), `ReferencePointPlacementOverlayThreed`                                              | same cascade as the FIRST point of a 3D drawing (`computeSnapTarget`): vertex → edge / midpoint → scan → ground grid node → surface under the cursor (base map plane or FACE of an existing annotation, nearest first, refined by vertex alignment); off every surface, a free point on the horizontal plane of the frame origin |

While the 3D placement is armed, the **drawing helper** (popper / Dessin
panel, `SectionDrawingHelperContent`) shows `SectionReferencePointPlacementHelper`
— no bottom toolbar. `selectIsReferencePointPlacementThreedActive` drives the
swap in `PopperMapListings`, `PanelDrawing` and `MainThreedEditor`; the X of
the helper exits through `useExitDrawingMode`.

Typed coordinates (3D, rectangle-sides pattern): `X` / `Y` / `Z` targets a
user coordinate, digits type it (`-` sign, Backspace). Buffers in
`threedEditor.referencePointPlacementMode` (`coordBuffers`, `currentAxis`),
keys handled by the overlay, maths in `utils/referencePointTypedCoords.js`. A
typed coordinate is forced on the point, the others follow the cursor; click
or Enter creates the point and clears the buffers; Escape clears them, then
exits.

## Rendering

A thin cross hair + small ring + the name, at a fixed screen size
(`REFERENCE_POINT_STYLE`), hidden in the captures.

- **2D** — `LayerReferencePoints2d` (mounted by `MainMapEditorV3`, both the
  MAP and BASE_MAPS instances): each point at its **orthogonal projection** on
  the displayed base map (`getReferencePointPxOnBaseMap`, horizontal and
  vertical base maps). The tooltip tells the distance to the plane when the
  point does not lie on it.
- **3D** — `threedEditor/js/ReferencePointsManager.js`
  (`sceneManager.referencePointsManager`, synced by
  `useSyncReferencePointsThreed`): one sprite per point, drawn over
  everything, out of the scene raycasts (`pickAt` = screen-space pick used by
  the click and the hover of `MainThreedEditor`).

Selection: item `{ id, type: "REFERENCE_POINT" }` of the shared selection
slice → `PopperReferencePoint` (where the annotation edit toolbar stands):
editable name, position lock, editable X / Y / Z (disabled while locked),
delete (also the Delete key).

## Drag & drop (2D)

Once selected, a mark can be dragged in the 2D editor (`LayerReferencePoints2d`,
self-contained pointer-capture gesture, crosshair cursor). Within the snap
radius only, the mark snaps on the vertices and segments of the displayed
annotations and on the other reference points (`getBestSnap`), else on a node
of the editor grid when it is displayed (`getGridSnap`); anywhere else it
follows the pointer freely. On drop (`useDropReferencePoint2d` →
`getReferencePointDropPatch`), with D = world move of the mark in the plane
of the base map:

- point **free**: the point is translated by D (its distance to the plane is
  kept);
- point **locked**: the point stays; the base map `position` is translated
  by −D (`setBaseMapPositionService`, same follow-ups as the 3D base map
  move), so the drop spot of the plan lies under the point.

## Snapping

- **3D**: each sprite carries `userData.isReferencePoint`; `buildIndex`
  (`useVertexSnap`) adds the visible ones as lone vertices, so every 3D tool
  snaps on them (drawing, annotation move / rotate targets, base map move /
  rotate, frame placement). The sync effect bumps the snap index epoch after
  posing the marks.
- **2D**: `MainMapEditorV3` passes the projections to `InteractionLayer`
  (`referenceSnapPoints`), which appends a pseudo annotation carrying
  id-less `_snapPoints` to `annotationsForSnap` — the channel `getBestSnap`
  and the ortho axis snap already read. Snapping on one creates an
  independent point.

## Not done

- No drag of a mark in the 3D editor (edit X / Y / Z in the toolbar).
- A locked drop only translates the base map (no rotation / scale from two
  points).
- The 2D placement always lands in the base map plane: no height input at
  creation, no typed coordinates (3D only).
