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
provenance) with a single version (**SVG — Image**: the top view rasterized by
the browser from the file itself — fonts, patterns and line widths as
authored — without the layers hidden in the dialog), normalized points and
the imported vectors.

**No application layer is created** (`db.layers` / `db.globalLayers` are not
touched). Each vector keeps the name of its layer in the source file
(`vectorLayerName`), and the provenance lists those layers:
`baseMap.svg.layers = [{ name, initiallyHidden, count }]`.

**No annotation listing is created.** The vectors are annotations owned by the
base map: `isBaseMapAnnotation: true`, no `listingId`, flagged `fromSVG` /
`fromDXF` (`isBaseMapVectorAnnotation` in `vectorImportSource.js`). As base
map annotations they stay out of the listings, counters, quantities, exports
of quantities, phasing, duplicates detection…

## Display

- The round vectors button of a base map row (`RowBaseMapInList`, next to the
  image button) shows / hides the vectors, like the « 3D » chip of a point
  cloud. State: `baseMaps.hiddenVectorsBaseMapIds` (Redux, session only).
  Image and vectors are independent: image off + vectors on = vectors alone.
- `useAnnotationsV2` only returns them to the callers passing
  `includeBaseMapVectors: true` (2D editor, 3D editor, base maps grid),
  whatever `hideBaseMapAnnotations` says. They survive the « Afficher les
  annotations » switch of the Fonds de plan module.
- **Layers of the source file**: the small arrow next to the vectors button
  opens a menu of checkboxes (one per layer, « Tout afficher / Tout
  masquer »). State: `baseMaps.hiddenVectorLayerNamesById` (Redux, session
  only); untouched, the layers hidden in the import dialog are the hidden
  ones (`utils/getHiddenVectorLayerNames`). The layers eyes of the
  application do not apply to vectors.
- **Read-only**: the vectors mirror the source file. In the 2D editor their
  nodes ignore the pointer (`StaticMapContent`: no hover, selection, drag nor
  context menu) unless the brush is armed, the lasso skips them, and
  `useAnnotationPermissions` refuses any edit of a vector or of one of its
  points. In the 3D editor their objects are out of every pick ray
  (`AnnotationsManager` finishing pass: `raycast` disabled, so no selection,
  hover, move, hide…) and of the lasso (`userData.isReadOnlyVector`).
- A Krto zip ships them with their base map (`createKrtoZip`).

## Turning vectors into annotations (« Pinceau »)

The 2D brush (`MESH_BRUSH`, see `src/Features/meshPaint/README.md`) detects
the imported vectors: a click on one creates the annotation(s) of the armed
template on it, in both target modes (« Partie » / « Annotation ») and
whatever the « Dupliquer » switch — the vector is reference data, it is never
converted and never a host of painted parts.

The options are the ones of the brush of the 3D editor, on the same state
(`mapEditor` slice), shown in the drawing helper by
`components/SectionVectorBrushOptions` while the base map is a vector import:

- **Partie peinte** (`meshBrushPartMode`, default after the template shape):
  « Facette » → a POLYGON on a FILLED vector (contour + holes); « Arête » →
  lines along its edges. A line vector has no facet: it always gives edges,
  whatever the part type.
- **Arêtes peintes** (`edgeScopeMode`): the clicked segment, the ring it
  belongs to (contour, hole, or the whole line), or every ring of the vector.
- **Annotation créée** (`meshBrushEdgeAnnotationType`): a line or a band
  (inside a closed ring, else on the side of `meshBrushStripOrientation`).
- « Créer une annotation » and « Ignorer les arêtes de facettes » are not
  shown: a vector always gives an annotation and has no facet seams.

The annotations are ordinary ones (listing of the template, points of their
own copied from `db.points`), tagged `createdFromVectorId` +
`createdFromVectorPart` ("FACE", "RING:n", "SEG:n:i"): the same part cannot
be created twice with the same template. All rows of a click are written in
one transaction. Texts are refused. Code: `utils/getVectorBrushItems` (rules
+ nearest segment, node-tested),
`services/createAnnotationsFromBaseMapVectorService`,
`hooks/useBaseMapVectorBrushClick` (wired in `InteractionLayer`).

Imports made before this model keep a dedicated listing and two versions
(provenance with `listingId`, `annotationsVersionId`, `referenceVersionId`):
for them the same button flips the active version (`getVectorImportDisplay`,
`isVectorImportAnnotationVisible`).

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
