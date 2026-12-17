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
- the canvas renderer, the vector pack (storage + single reader, see
  [VECTOR_PACK.md](VECTOR_PACK.md)), the atomic persistence, the creation
  hook (`useCreateBaseMapFromVectorDrawing`, driven by a `source` descriptor)
  and the dialog (`DialogVectorImport`).

`Features/dxf` and `Features/svg` only hold their parser, their provenance
tags and their thin dialog / hook wrappers. A base map keeps its provenance
under `baseMap.dxf` or `baseMap.svg` (same shape); read it through
`getBaseMapVectorImport(baseMap)`.

## What an import creates

Same records as a DXF import: source file, base map (`fromSVG: true`, `svg`
provenance) with a single version (**SVG — Image**: the top view rasterized by
the browser from the file itself — fonts, patterns and line widths as
authored — without the layers hidden in the dialog) and the **vector pack**:
one binary file holding every imported vector (`baseMap.svg.vectors.fileName`,
[VECTOR_PACK.md](VECTOR_PACK.md)).

**No annotation, no annotation listing, no application layer** (`db.layers` /
`db.globalLayers` are not touched). Each vector keeps the name of its layer
in the source file, and the provenance lists those layers:
`baseMap.svg.layers = [{ name, initiallyHidden, count }]`. Not being
annotations, the vectors stay out of the listings, counters, quantities,
exports of quantities, phasing, duplicates detection, selection, lasso…

## Display

- The round vectors button of a base map row (`RowBaseMapInList`, next to the
  image button) shows / hides the vectors, like the « 3D » chip of a point
  cloud. State: `baseMaps.hiddenVectorsBaseMapIds` (Redux, session only).
  Image and vectors are independent: image off + vectors on = vectors alone.
- **Layers of the source file**: the small arrow next to the vectors button
  opens a menu of checkboxes (one per layer, « Tout afficher / Tout
  masquer »). State: `baseMaps.hiddenVectorLayerNamesById` (Redux, session
  only); untouched, the layers hidden in the import dialog are the hidden
  ones (`utils/getHiddenVectorLayerNames`). The layers eyes of the
  application do not apply to vectors.
- Drawn by the editors from the pack, batched (2D editor, base maps grid, 3D
  editor): see [VECTOR_PACK.md](VECTOR_PACK.md). They do not depend on the
  « Afficher les annotations » switch of the Fonds de plan module.
- **Read-only**: the vectors mirror the source file and are not objects of
  the editors — no hover, selection, drag, context menu nor pick ray.
- A Krto zip ships the pack with the other files of its base map.

## Turning vectors into annotations (« Pinceau »)

The 2D brush (`MESH_BRUSH`, see `src/Features/meshPaint/README.md`) detects
the imported vectors: a click on one creates the annotation(s) of the armed
template on it, in both target modes (« Partie » / « Annotation ») and
whatever the « Dupliquer » switch — the vector is reference data, it is never
converted and never a host of painted parts. The vector under the cursor is
found through the spatial index of the pack and outlined
(`components/LayerBaseMapVectorBrushHover`); an annotation under the cursor
keeps the priority.

The options are the ones of the brush of the 3D editor, on the same state
(`mapEditor` slice), shown in the drawing helper by
`components/SectionVectorBrushOptions` while the base map is a vector import:

- **Partie peinte** (`meshBrushPartMode`, default after the template shape):
  « Facette » → a POLYGON on a FILLED vector (contour + holes) or on the
  surface enclosed by a CLOSED line (outline of a room, of a hatched zone);
  « Arête » → lines along its edges. An open line has no facet: it always
  gives edges, whatever the part type. In « Facette » mode the smallest
  closed shape around the cursor wins over the lines under it
  (`pickPackEnclosingShape`): the hatching of a zone does not hide the zone.
- **Arêtes peintes** (`edgeScopeMode`): the clicked segment, the ring it
  belongs to (contour, hole, or the whole line), or every ring of the vector.
- **Annotation créée** (`meshBrushEdgeAnnotationType`): a line or a band
  (inside a closed ring, else on the side of `meshBrushStripOrientation`).
- « Créer une annotation » and « Ignorer les arêtes de facettes » are not
  shown: a vector always gives an annotation and has no facet seams.

The annotations are ordinary ones (listing of the template, points of their
own copied from the pack), tagged `createdFromVectorId`
(`<baseMapId>:<index in the pack>`) + `createdFromVectorPart` ("FACE",
"RING:n", "SEG:n:i"): the same part cannot be created twice with the same
template. All rows of a click are written in one transaction. Code:
`utils/getVectorBrushItems` (rules, node-tested),
`services/createAnnotationsFromBaseMapVectorService`,
`hooks/useBaseMapVectorBrushClick` (wired in `InteractionLayer`).

## Closed zones (« Détection au survol », S)

The surface detection of the polygon tool (`detectPolygonFromAnnotations`)
also closes zones with the imported vectors: the segments of the pack around
the cursor are fed to it as thin lines, next to the annotations
(`InteractionLayer.withBaseMapVectorSegments`). Hidden vectors and hidden
source layers bound nothing.

Imports made before the base-map-owned model keep a dedicated listing and two
versions (provenance with `listingId`, `annotationsVersionId`,
`referenceVersionId`): for them the vectors button flips the active version
(`getVectorImportDisplay`, `isVectorImportAnnotationVisible`).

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
- `text` / `tspan` become texts of the pack, in Arial.
- Pattern fills become the app's diagonal hatching; gradients a plain colour.
- Styles: presentation attributes, `style=""` and simple `<style>` selectors
  (tag, `.class`, `#id`).

## Limits

Images, masks, clip paths, filters, markers and nested viewport scaling are
ignored and reported in the dialog. Same size limits as the DXF import.
