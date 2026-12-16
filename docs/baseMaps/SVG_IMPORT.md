# SVG base maps

The **Fichier SVG** card sits next to **Fichier DXF** in the **Autres
méthodes** sub-section of the creation section, and the drop zone accepts
`.svg` files. The import follows the DXF flow (see
[DXF_IMPORT.md](DXF_IMPORT.md)): preparation dialog, parsing in a worker, no
record until the user confirms, then one atomic write.

## Shared code: `Features/vectorImport`

Everything that does not depend on the file format lives in
`src/Features/vectorImport/` and is named after vectors, never after a format:

- the neutral drawing (`createVectorDrawingBuilder`): objects (`POLYLINE`,
  `POLYGON`, `TEXT`), layers, skipped / warning report;
- the drawing-to-image frame (`vectorFrame`, Y up or `yDown`);
- the canvas renderer, the record builder, the atomic persistence, the
  creation hook (`useCreateBaseMapFromVectorDrawing`, driven by a `source`
  descriptor) and the dialog (`DialogVectorImport`).

`Features/dxf` and `Features/svg` only hold their parser, their provenance
tags and their thin dialog / hook wrappers. A base map keeps its provenance
under `baseMap.dxf` or `baseMap.svg` (same shape); read it through
`getBaseMapVectorImport(baseMap)`. Rows are flagged `fromDXF` / `fromSVG`.

## What an import creates

Same records as a DXF import: source file, base map (`fromSVG: true`, `svg`
provenance), a dedicated **SVG — name** annotation listing, layers, normalized
points and two versions with the same coordinates:

- **SVG — Annotations** (active): blank sheet + the imported annotations;
- **SVG — Image de référence**: the top view image, rasterized by the browser
  from the file itself (fonts, patterns and line widths as authored), without
  the layers hidden in the dialog.

The **Vecteur** chip of the base maps list (DXF and SVG imports) flips
between the two: on = vectors, off = their image. It activates the matching
version; `isVectorImportAnnotationVisible` hides the imported annotations
while the reference image is active.

## Scale

An SVG has no real-world unit. The dialog asks for the real width of the
drawing, typed directly or derived from **Fixer une cote**: two points picked
on the preview (vertex snap) and their real distance.

## Geometry

- The frame is the `viewBox` (no margin), so image and annotations overlap.
- Layers: the groups of the first level holding several drawn elements
  (single wrapper groups are walked through); `inkscape:label`, else `id`.
  A group hidden in the file (`display: none`) is a layer initially hidden.
  Elements outside a group go to the layer « Dessin ».
- `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon` become
  polylines, or polygons when filled (inner subpaths become cuts). Curves and
  arcs are sampled. `use` / `symbol` and `transform` are expanded.
- Stroke widths are kept as real-world widths (`strokeWidthUnit: "CM"`).
- `text` / `tspan` become FREE_TEXT annotations in Arial.
- Pattern fills become the app's diagonal hatching; gradients a plain colour.
- Styles: presentation attributes, `style=""` and simple `<style>` selectors
  (tag, `.class`, `#id`).

## Limits

Images, masks, clip paths, filters, markers and nested viewport scaling are
ignored and reported in the dialog. Same size limits as the DXF import.
