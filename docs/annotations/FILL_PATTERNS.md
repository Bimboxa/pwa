# Fill patterns (« Motif »)

Surface annotations (POLYGON, RECTANGLE) can be filled with a hatch pattern —
cross hatching, concrete, any pattern of a `.pat` file — on top of the
historical fill types (`SOLID`, `HATCHING`, `HATCHING_LEFT`).

Code: `src/Features/fillPatterns/`.

## Storage

Three fields, on the annotation template and on the annotation:

| Field              | Value                                                   |
| ------------------ | ------------------------------------------------------- |
| `fillType`         | `"PATTERN"`                                             |
| `fillPattern`      | `{ key, name, description?, lines, tile? }` — embedded   |
| `fillPatternScale` | number, default 1                                       |

The pattern is **embedded** in the row, never a reference to a library: a row
renders the same on every device and survives exports / imports as is.

`fillPattern` and `fillPatternScale` have no padlock of their own: they follow
the `fillType` one (`getAnnotationPropsFromAnnotationTemplateProps`).

## Pattern model = AutoCAD PAT

`lines` is the list of line families of a `.pat` definition:

```
{ angle, x, y, dx, dy, dashes }
```

- Y-up, `angle` in degrees counter-clockwise;
- `(x, y)`: a point of the first line;
- `dx` / `dy`: shift from one line to the next, **in the frame of the line**
  (along it / across it);
- `dashes`: `> 0` stroke, `< 0` gap, `0` dot; empty = solid line.

This is what a DXF / DWG HATCH carries, so what is drawn is what is exported.

`tile` (optional, built-in patterns only) is the same drawing as one square
tile `{ size, segments, dots }`: a single SVG `<pattern>` instead of one per
family. `buildLatticePattern` produces both from the same marks, and
`fillPatterns.test.mjs` checks that the lines redraw the tile exactly.

## Units

Pattern units are **millimetres on the sheet** (print zone of the base map,
A4 otherwise — same page scale as the cotes, `getCotePageScale`), times
`fillPatternScale`. `getFillPatternMetrics(annotation)` gives the size of one
unit in image pixels. The pen width (0.25 mm) is not scaled.

Metric `.pat` files (`acadiso.pat`…) come out at their nominal size; an
imperial file (inches) needs a scale of 25.4.

## Rendering (2D)

`FillPatternLayers` paints the shape once per SVG tile
(`getFillPatternTiles`). A line family is a lattice of dashes: a
`period × dy` rectangle sheared by `dx / dy` and rotated by `angle`, which an
SVG `patternTransform` expresses exactly — no clipped line is ever computed.
The pattern origin is the top-left corner of the base map image.

Used by `NodePolylineStatic` (POLYGON), `NodeRectangleStatic` (in the frame of
the rectangle), `AnnotationTemplateIcon` and the picker swatches.

Not handled: the 3D viewer and « Fusionner » (`mergeAnnotationsOnImage`) draw
a pattern-filled surface as a plain fill.

## Picking and importing

`FieldFillCompact` → « Motif » button → `PopoverFillPattern`:

- built-in patterns (`data/builtInFillPatterns.js`);
- patterns imported from `.pat` files (`parsePatFile`), kept on the device in
  `localStorage` (`services/fillPatternsLibrary.js`) — a picking list only;
- the scale.

Every pattern coming from outside (file, JSON import) goes through
`sanitizeFillPattern`.

## DXF export

`exportAnnotationsAsDxfService` writes one HATCH per pattern-filled POLYGON
(contour + cuts as inner loops), with the pattern definition lines in drawing
units (`getFillPatternHatchLines`) and the same origin as the editor. The two
historical hatchings are exported as the built-in 45° / 135° patterns.

Differences with PAT to keep in mind: in a HATCH the offset between two lines
(codes 45 / 46) is a vector of the drawing, not of the line frame.

DWG: there is no DWG writer; the DXF opens in AutoCAD / BricsCAD / ZWCAD…,
which save it as DWG with the hatches intact.
