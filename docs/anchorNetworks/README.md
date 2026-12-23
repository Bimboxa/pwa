# Anchor networks (« Réseaux de points d'ancrage »)

A network is a chain of anchor points drawn like a polyline on a base map,
for a **scope**. Moving one of its points carries the points **after** it —
translation + rotation, as a rigid arm — and the annotation vertices lying on
the anchored points deform with them. The points **before** it never move.

Feature folder: `src/Features/anchorNetworks`. 2D editor only.

## Data

Table `db.anchorNetworks` (Dexie v52):

```
{ id, projectId, scopeId, baseMapId, name, points: [{ id, x, y, anchored }] }
```

- `x, y`: **normalized `[0..1]`** vs the image size of the base map, like
  `db.points`. `useAnchorNetworksOnBaseMap(baseMap)` resolves them to the
  pixel frame of the annotations.
- `anchored` (default `true`): the point carries the annotation vertices
  lying on it. Off, it moves alone.
- Names: `getNextAnchorNetworkName` = « Réseau `<max + 1>` ».
- Shared table (no ownership guard), soft-deleted, undoable (`UNDO_TABLES`).
- Ships with the scope: `createKrtoZip`, `createProjectExportZip`,
  `duplicateScopeService`; removed by `clearScopeDataService` and
  `deleteProjectLocalDataService`.

UI state (Redux slice `anchorNetworks`, session): `visible` (on by default)
and `annotationsDisplay` (`ALL` / `CONNECTED_ONLY`).

## Connection of the annotations

There is **no stored link**. An annotation vertex (contour or cut, a
`db.points` row) is connected to a network point when both lie at the same
place — within `ANCHOR_CONNECTION_TOLERANCE_PX` (0.5 px of the image),
`utils/getAnchorNetworkConnections.js`. In practice:

- the network points are snap targets of every 2D tool (they ride the
  `referenceSnapPoints` channel of `InteractionLayer`), so a vertex drawn /
  dragged onto one shares its exact coordinates;
- a network drawn over existing annotations snaps on their vertices.

Only the annotations **displayed** in the editor are read (the list
`MainMapEditorV3` works on): a hidden annotation does not follow.

To move a point without its annotations (or to hook it on other vertices):
switch its anchoring off, drag it, switch it back on.

## Move (rigid arm)

`utils/computeAnchorNetworkMove.js` — point `i` dragged to `target`:

- points `< i`: unchanged;
- point `i`: `target`;
- points `> i`: translated with the point and turned around it by the angle
  the segment `(i - 1 → i)` turned by (its length may change: no scaling);
- `i = 0`: no segment before it — the whole network is translated.

`getConnectedPointMoves` then sends every connected vertex of an anchored
point that moved onto the new position of its point.

Commit = `moveAnchorNetworkPointsService`: the network row + `db.points`
(`bulkUpdate`) in **one transaction and one undo step**, then the glued
openings of the touched annotations are reflowed and
`triggerAnnotationsUpdate()` is dispatched once.

## Commands

Section « Réseaux de points d'ancrage » of the default toolbar layout (2D
editor), all tagged `DRAWING_COMMAND`:

- `TOGGLE_ANCHOR_NETWORKS` — shows / hides the networks. Hidden, they are
  neither drawn nor snappable, and the display option below is suspended.
- `DRAW_ANCHOR_NETWORK` — arms the click-by-click polyline draw
  (`POLYLINE_CLICK`) with a draft flagged `isAnchorNetwork`
  (`utils/anchorNetworkDraw.js`): same snaps, axis locks and keys as a
  polyline. `MainMapEditorV3` routes the commit of that draft to
  `useCommitAnchorNetwork2d` — no annotation is created; the tool is
  disarmed and the new network selected.
- `MANAGE_ANCHOR_NETWORKS` « Annotations du réseau » — panel
  (`SectionManageAnchorNetworks`): the switch « N'afficher que les
  annotations connectées » (filter applied to the `annotations` list of
  `MainMapEditorV3`, display only), the networks of the base map (select,
  delete) and the connected annotations (click = select). The button is lit
  while the filter is on.

## Rendering and interaction

`LayerAnchorNetworks2d`, mounted by `MainMapEditorV3` after the annotation
layers (drawn over every annotation), hidden in the captures:

- dashed chain; a click on the line selects the network (selection item
  `{ id, type: "ANCHOR_NETWORK" }`) and shows its vertices — **filled =
  anchored**, hollow = anchoring off;
- click on a vertex: toggles its anchoring;
- drag of a vertex: the rigid-arm move, with dashed ghosts of the deformed
  annotations. The dragged vertex snaps like a polyline vertex being edited:
  `InteractionLayer` exposes `computeExternalDragSnap` /
  `clearExternalDragSnap` on its ref (vertex / midpoint / segment, then the
  distant-point axis lock, then the editor grid — with the usual markers).
  Shift = ortho constraint from the previous point;
- Delete / Backspace: removes the selected network (the annotations keep
  their geometry).

## Tests

```
node --test src/Features/anchorNetworks/utils/anchorNetworks.test.mjs
```
