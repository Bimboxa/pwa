# « Contour auto » — outer walls read from the vectors of a base map

Command `AUTO_OUTLINE` of the commands toolbar (2D editor), next to
« Ligne auto » ([`AUTO_LINE.md`](AUTO_LINE.md)) and offered under the same
condition: the displayed base map carries a vector pack. It reads the
**outer walls of the main building** of a level plan and proposes them as
bands (`STRIP`), as continuous as possible, whose **main line runs on the
inner face** of the wall (the band goes towards the outside).

## User flow

Same as « Ligne auto »: the click arms the `AUTO_OUTLINE` drawing mode, the
detection runs at once and again at each option change, the candidates flash
in green, **Space** creates them in one batch, **Escape** drops them then
leaves the mode. The template armed by the drawing in progress, if any, is
the template of the bands (`mapEditor.autoLineTemplateId`).

The drawing helper is `SectionAutoLineOptions` with the `outline` prop: the
thickness range and the visible zone switch of « Ligne auto » (same session
state), without the line / band choice.

« Limiter à la zone visible »: the exterior is always read on ALL the
displayed vectors (a building cut by the viewport would be open); the switch
only keeps the outer walls crossing the viewport, and makes the main
building the largest one having a wall in the viewport (a sheet carrying
several plans).

## Detection (`vectorImport/utils/detectAutoOutline.js`, pure, unit tested)

1. **Walls** — the wall pieces of « Ligne auto » (`prepareAutoLines`): two
   parallel lines, the thickness of a piece being the distance to the
   neighbouring parallel line. Only walls are read: sheet frame, dimension
   lines, axes, furniture play no part in the contour.
2. **Outside** (`utils/createOutlineRaster.js`) — the pieces are merged
   across the openings (collinear, same thickness, gap of 4 m at most), then
   painted as solid bands on a grid (cell = half the minimal thickness,
   4 million cells at most). A flood started at the border of the grid gives
   the exterior; it only runs through the cells further than a _closing
   distance_ from every wall, then grows back to the faces, so a gap narrower
   than twice that distance lets nothing in. Three distances are tried (15,
   40, 80 cm): the smallest one enclosing at least 80 % of what the largest
   encloses is kept. What is not outside is labelled by connected component:
   the largest one is the main building.
3. **Outer walls** — the part of a piece having the exterior on one face and
   the main building on the other (read a cell and a half away from each
   face). A short hole in such a part is filled (a wall butting against the
   facade from the outside). A piece with the exterior on both faces (fence,
   detached wall) or on none (partition) is dropped. The path of the band is
   put on the face of the building side (`piece.flipFace`, read by
   `createWalls`).
4. **Mask, then joining**, with the code of « Ligne auto » (visible
   annotations mask the detection; corners merged or joined, T junctions).
   Collinear bands are also merged across the openings of the facade, up to
   4 m: a gap is bridged when the exterior runs along it on the band side
   (`joinWalls`, `bridge` option).
5. **Last check** — a joined band whose main line ended on the exterior face
   is moved onto its other face (`flipStrip`), and the joining runs once
   more.

6. **Closing** — a band whose two ends meet (corner join of its own ends)
   becomes a **closed band** (`closeLine: true`): one vertex at the corner,
   no overlapping ends. An open band looping onto itself is filled as a whole
   by the band renderer (`geometry/utils/getStripePolygons` resolves the
   self-crossing of its offset into its outer boundary), and its two ends
   cross at the corner. The band of a closed `STRIP` is read from its ring
   (orientation 1 = out of the ring, `geometry/utils/offsetPolygon`), so the
   orientation is rewritten at that step; the mask of the detection reads
   closed bands the same way. The flashing preview draws the band with its
   hole (`getAutoLineShape`, `holes` of `TransientDetectedStripsLayer`).

The result is a list of `STRIP` lines in the format of `detectAutoLines`:
they are published and created through the path of « Ligne auto »
(`detectedSimilarStrips` event flagged `isAutoLine`, `commitAutoLines`,
`createAutoLineAnnotationsService`).

Two rules are looser than in « Ligne auto », so that the contour closes:

- a wall piece may be as short as **half its thickness** (`minLengthRatio`
  of `prepareAutoLines`, `prepareAutoOutline`): a facade stopping against a
  wall that turns right after leaves a stub shorter than it is thick;
- two ends also meet at a corner lying up to 3 maximal thicknesses **ahead**
  of both of them (`joinWalls`, `farCorner` option), when the main lines
  stretched to that corner stay inside: an inner wall butting against a
  corner eats the inner faces, and the two ends stop too far from the corner
  for the usual reach (1.5 thickness).

## Wiring

| Piece                     | File                                                                |
| ------------------------- | ------------------------------------------------------------------- |
| Command, button, mode key | `commandsToolbar/commands/autoOutline/`                             |
| Shared mode test          | `isAutoWallMode` (`autoOutline/autoOutlineMode.js`)                 |
| Options (session state)   | those of « Ligne auto » (`mapEditorSlice`, `autoLine*`)             |
| Helper body               | `vectorImport/components/SectionAutoLineOptions.jsx` (`outline`)    |
| Run                       | `vectorImport/hooks/useAutoOutlineDetection.js` (`MainMapEditorV3`) |
| Commit                    | `vectorImport/hooks/useAutoLineDetection.js` (`commitAutoLines`)    |

## Known limits

- An opening wider than 4 m, or between two walls of different thicknesses,
  is not bridged; when it is also wider than the closing distance, the room
  behind it is read as outside and the contour follows the walls of that
  room.
- A balcony or a terrace drawn with walls (two parallel lines within the
  thickness range) belongs to the building.
- Inner courtyards are not part of the contour (the flood starts outside).
- A layered outer wall gives the band of its outer layer only.
