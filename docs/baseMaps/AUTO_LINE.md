# « Ligne auto » — walls read from the vectors of a base map

Command `AUTO_LINE` of the commands toolbar (2D editor). Offered only while
the displayed base map carries a vector pack (DXF / SVG / PDF import, see
[`VECTOR_PACK.md`](VECTOR_PACK.md)). It reads the **walls** drawn by the
vectors — two parallel lines — and proposes one line or band per wall, already
joined.

## User flow

1. Click « Ligne auto »: the `AUTO_LINE` drawing mode is armed. The template
   armed by the drawing in progress, if any, is kept as the template of the
   lines to create (`mapEditor.autoLineTemplateId`); otherwise the annotations
   are created without template, at 80 % opacity.
2. The drawing helper (`SectionAutoLineOptions`) shows the template of the
   created annotations (icon + name, own section) then the options:
   - « Annotation créée »: **Ligne** (`POLYLINE` on the axis of the wall) or
     **Bande** (`STRIP` on one face of the wall, band towards the other);
   - « Épaisseur des murs »: mini / maxi in cm (default 7 → 30);
   - « Limiter à la zone visible » (checked by default): only the vectors
     crossing the viewport are read; unchecked, the whole base map.
3. No launch button: the detection runs when the mode is armed and again
   each time an option changes (the thickness fields change the option when
   they are left or on Enter, not on each key). The candidates flash in
   green.
4. **Space** creates every candidate in one batch; **Escape** drops the
   candidates, a second Escape leaves the mode.

Hidden source layers of the vectors are not read: hiding the axes, the
furniture or the hatching layer is the way to keep them out of the detection.

## Mask

The visible annotations of the base map mask the detection: the part of a
wall lying on the band of a `STRIP` / `POLYLINE` (width in cm) or inside a
`POLYGON` / `RECTANGLE` is not proposed. A second run after Space therefore
proposes nothing more. Existing annotations are never edited.

## Detection (`vectorImport/utils/detectAutoLines.js`, pure, unit tested)

0. **Arcs** (`vectorImport/utils/findVectorArcs.js`) — a vector file draws a
   curve as a run of short segments. The segments following each other
   (shared end, turn under 40°) are chained and the circular arcs are read
   out of each chain with the code of « Détecter les arcs »
   (`geometry/utils/fitArcSplineThroughPolyline.js`); a closed, evenly
   chorded chain on one circle is a full circle. The segments of an arc
   leave the straight segments. Two **concentric** arcs whose radii differ
   by a wall thickness give a curved piece over the angle they share (a
   third concentric arc between the two cuts it).
1. **Pairing** — each segment is compared with the parallel segments around
   it (3° tolerance). The length over which two of them face each other is a
   wall piece; its thickness is their distance. A third parallel line between
   the two cuts the piece (a layered wall gives one piece per layer). Pieces
   shorter than their thickness are dropped, and so are regular patterns (a
   line with the same spacing on both sides: stair treads, tiling).
2. **Thickness** — measured by steps of 0.5 cm, then snapped onto the most
   common thickness within 1 cm (« same thickness » survives rounding).
3. **Mask** — pieces are taken longest first; what lies on a visible
   annotation or on an already taken piece is removed.
4. **Joining** — with the rules of « Joindre »
   (`annotations/utils/computeJoinAnnotationEnds.js`, building blocks exported
   for that purpose):
   - collinear pieces of the same thickness are merged first (mouth of a T
     junction, line cut by a vertex), across a gap of one wall thickness at
     most (door openings stay open);
   - corners: merged into one polyline when the thicknesses match, joined by
     the corner rule otherwise;
   - T junctions: the free end enters the host band by 1 cm.

   Two bands of the same thickness lying on opposite faces of their walls
   cannot chain: the single-segment one is moved onto its other face first.

A curved piece goes through the mask and the joining as a finely chorded
path (so a curved wall chains with the straight wall that continues it),
then the same arc code turns the chords back into arcs: the lines carry
`square → circle → square` points, and the creation service writes the
`circle` type on the point refs. A curved band lies on the outer arc, band
towards the centre.

Everything happens in memory: the result is a list of joined lines, written
once.

## Wiring

| Piece                     | File                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Command, button, mode key | `commandsToolbar/commands/autoLine/`                                                                                |
| Options (session state)   | `mapEditorSlice`: `autoLineType`, `autoLineMinCm`, `autoLineMaxCm`, `autoLineVisibleZoneOnly`, `autoLineTemplateId` |
| Helper body               | `vectorImport/components/SectionAutoLineOptions.jsx`                                                                |
| Segments of a zone        | `getPackSegmentsInRect` (`vectorPackIndex.js`), `picker.getSegments(rect)`                                          |
| Run + commit              | `vectorImport/hooks/useAutoLineDetection.js` (mounted by `MainMapEditorV3`)                                         |
| Batch creation            | `vectorImport/services/createAutoLineAnnotationsService.js`                                                         |

The candidates reach `InteractionLayer` through the `detectedSimilarStrips`
window event (same green layer and same Space path as « Détection
similaire »); `handleCommitSimilarStrips` routes the strips flagged
`isAutoLine` to `commitAutoLines`.

The created annotations carry `createdFromAutoLine: true` and the measured
thickness (`strokeWidth` in cm) — a template that locks its stroke width
(padlock) still wins at read time.

## Hover « Ligne auto » while drawing a line

While a polyline / band tool is armed (`AUTO_LINE_HOVER_MODES`, draft of type
`POLYLINE` or `STRIP`) on a base map carrying vectors, the drawing helper
shows a one-line section « Ligne auto » (`SectionAutoLineHover`): a switch,
toggled with **S**. A band tool shares S with « Inverser le sens de la
bande »: S toggles the switch before the first point of the band, and flips
the side of the band once a point is placed.

- On, the wall under the cursor flashes in green: the **longest straight
  line** lying between two parallel vector lines. It is read by the same
  detection with `joinMode: "COLLINEAR"` (collinear pieces merged, no corner,
  no T junction), on the whole base map, with the thickness range of the
  command and the visible annotations as the mask. A band tool gives a
  `STRIP`, a polyline tool a `POLYLINE` on the axis.
- **Space** creates the line with the armed template (measured thickness).
  The drawing in progress is left as it is.
- « Joindre aux annotations existantes » (checked by default): the new line
  is joined with the walls already drawn around it
  (`utils/computeAutoLineJoin.js`, pure, unit tested) — an end of the new
  line against an end of an existing wall (merged when template, type and
  width match, one merge at most; corner rule otherwise), the free ends of
  the existing walls lying on the new line (T junction, 1 cm inside), the
  free ends of the new line facing an existing wall.
- The switch and the image detection (S / J) exclude each other: they share
  the green layer and the Space key.

Performance: the wall pieces of the vectors (`prepareAutoLines`) are computed
once per vectors + thickness range, the masked lines once per annotations
change; a mouse move is a pick among the lines (`pickAutoLineEntry`).

One write: the rows of the new line are built in memory
(`buildAutoLineRecords`), the joins are computed in memory, then
`applyJoinAnnotationsService` adds the new rows (`pendingRecords`) and
applies the moves / merges in ONE transaction — one undo step, one refresh.

| Piece                | File                                                          |
| -------------------- | ------------------------------------------------------------- |
| State                | `mapEditorSlice`: `autoLineHoverEnabled`, `autoLineHoverJoin` |
| Offered modes, pick  | `vectorImport/utils/autoLineHover.js`                         |
| Helper section       | `vectorImport/components/SectionAutoLineHover.jsx`            |
| Hover + commit       | `vectorImport/hooks/useAutoLineHover.js`                      |
| Join pass            | `vectorImport/utils/computeAutoLineJoin.js`                   |
| Mouse move, S hotkey | `mapEditor/components/InteractionLayer.jsx`                   |

## « Contour auto »

The sibling command `AUTO_OUTLINE` keeps only the outer walls of the main
building, as bands whose main line runs on the inner face: see
[`AUTO_OUTLINE.md`](AUTO_OUTLINE.md). It reuses the stages of this detection
(`prepareAutoLines`, mask, joining) through the named exports of
`detectAutoLines.js`.

## Known limits

- Windows drawn as several parallel lines inside a wall, or furniture made of
  two parallel lines within the thickness range, are read as walls: hide
  their layer or narrow the thickness range.
- A grid axis running inside a wall cuts it: hide the axes layer.
- Curved walls are read when both faces are circular and concentric; other
  curves (ellipses, splines) are not.
