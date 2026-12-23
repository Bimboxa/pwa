# Anchor networks (« Réseaux de points d'ancrage »)

A network is a graph of anchor points drawn like polylines on a base map,
for a **scope**. Moving one of its points carries the branches of the network
without locked point — translation + rotation, as a rigid arm — and the
vertices of the displayed annotations lying on the points that move deform
with them. The branches holding a **locked** point never move.

Lines that meet belong to the **same network**: a line drawn onto an existing
network joins it (see « Meeting lines »).

Feature folder: `src/Features/anchorNetworks`. 2D editor only.

## Data

Table `db.anchorNetworks` (Dexie v52):

```
{ id, projectId, scopeId, baseMapId, name,
  points: [{ id, x, y, locked }],
  segments: [{ a, b, via? }] }
```

- `segments` (point ids): straight from `a` to `b`, or — with `via` — the
  arc of circle from `a` to `b` through the point `via` (a point of the
  network like the others). Rows stored before the segments have none: they
  are a chain, read as the consecutive pairs of their points
  (`getAnchorNetworkSegments`, `utils/anchorNetworkGraph.js`).

- `x, y`: **normalized `[0..1]`** vs the image size of the base map, like
  `db.points`. `useAnchorNetworksOnBaseMap(baseMap)` resolves them to the
  pixel frame of the annotations.
- `locked` (default `false`, the first point of a new network is locked):
  the point marks the branch of the network that stays when another point
  is dragged. Toggled by a click on the vertex.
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

The coupling is systematic: there is no per-point opt-out.

## Meeting lines

`utils/mergeAnchorNetworkDraw.js`, run at the commit of a drawn line
(`commitAnchorNetworkDrawService`) against the networks of the scope on the
base map. The line meets a network when:

- one of its points lies on a point of the network — the point is shared;
- one of its points lies on a straight segment of the network, or a point of
  the network lies on one of its straight segments — the segment is cut
  there;
- one of its straight segments crosses a straight segment of the network —
  both are cut at the crossing.

Arcs only meet by their points. Same tolerance as the annotation connections
(`ANCHOR_CONNECTION_TOLERANCE_PX`).

The networks met and the line become one network: the oldest one met keeps
its id, its name and its locks, the others are soft-deleted, the new points
are unlocked. Meeting none, the line is a new network (first point locked).
One transaction, one undo step. A line closed on its own first point shares
it (closed loop).

Not handled: two existing networks brought together by a point drag stay
two networks.

## Move (rigid arm)

`utils/computeAnchorNetworkMove.js` — point `i` dragged to `target`. Taking
`i` out cuts the network into branches (`getAnchorNetworkMoveSetup`):

- a branch holding a locked point stays;
- the other branches follow the point.

Without any locked point, the first point of the network acts as the locked
one. The lock of the dragged point itself is not read. On a plain chain:

| Locked points            | Fixed        | Follow the point |
| ------------------------ | ------------ | ---------------- |
| none, or before `i` only | points `< i` | points `> i`     |
| after `i` only           | points `> i` | points `< i`     |
| on both sides            | all others   | none             |

In a closed loop the rest of the loop is one branch: with a lock on it, the
dragged point moves alone.

The following points are translated with the point and turned around it by
the angle the segment (pivot → `i`) turned by (its length may change: no
scaling), the pivot being the neighbour of `i` in a fixed branch. Without a
single such neighbour (end of a branch, junction of several fixed branches)
they are only translated.

`getConnectedPointMoves` then sends every connected vertex of a point that
moved onto the new position of its point.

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
  polyline. The draft toolbar offers its tool group
  (`DRAWING_TOOLS_BY_TYPE.ANCHOR_NETWORK`, recognized from the draft flag by
  `getDraftFieldVisibility` — `utils/anchorNetworkTools.js`): click by
  click, rectangle, segment, circle centre / radius, circle by 3 points, each
  borrowing the matching `POLYLINE_*` mode. `MainMapEditorV3` routes the
  commit of that draft to `useCommitAnchorNetwork2d`, which reads the clicks
  with the armed mode (a rectangle is a closed loop of 4 points, a circle
  two arcs) — no annotation is created; the tool is disarmed and the network
  selected.
- `MANAGE_ANCHOR_NETWORKS` « Annotations du réseau » — panel
  (`SectionManageAnchorNetworks`): the switch « N'afficher que les
  annotations connectées » (filter applied to the `annotations` list of
  `MainMapEditorV3`, display only), the networks of the base map (select,
  delete) and the connected annotations (click = select). The button is lit
  while the filter is on.

## Rendering and interaction

`LayerAnchorNetworks2d`, mounted by `MainMapEditorV3` after the annotation
layers (drawn over every annotation), hidden in the captures:

- dashed lines (straight segments and arcs, `getAnchorNetworkPath`); a
  click on the line selects the network (selection item
  `{ id, type: "ANCHOR_NETWORK" }`) and shows its vertices — **filled =
  locked**, hollow = free;
- click on a vertex: toggles its lock;
- drag of a vertex: the rigid-arm move, with dashed ghosts of the deformed
  annotations. The dragged vertex snaps like a polyline vertex being edited:
  `InteractionLayer` exposes `computeExternalDragSnap` /
  `clearExternalDragSnap` on its ref (vertex / midpoint / segment, then the
  distant-point axis lock, then the editor grid — with the usual markers).
  Shift = ortho constraint from the neighbour of the fixed branch;
- Delete / Backspace: removes the selected network (the annotations keep
  their geometry).

## Tests

```
node --test src/Features/anchorNetworks/utils/anchorNetworks.test.mjs
```
