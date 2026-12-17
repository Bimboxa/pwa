# Vectors of a PDF base map

A base map made of a PDF page can keep the **vector linework of that page**
next to its image: same storage and same reader as the vectors of a DXF / SVG
import (one binary file, the vector pack — [VECTOR_PACK.md](VECTOR_PACK.md)),
so the 2D editor, the base maps grid, the 3D editor, the brush (« Pinceau »)
and the hover detection (S) work on them with no extra code.

Code: `src/Features/pdfVectors/` (extraction, filters, panel, preview) and
`src/Features/baseMapCreator/` (dialog wiring, creation).

## In the creator dialog

Left column of `PageBaseMapCreator` — what is taken from the PDF — with a
toggle **Pages** (page thumbnails) / **Vecteurs** (filters), 300 px wide in
both modes. The right column stays the list of the base maps
to create.

- The vectors of the page on screen are read once its image is displayed
  (`hooks/usePdfVectorSelection`); the toggle shows their number in a
  secondary-colour chip. A scanned plan has none.
- **Vecteurs** mode (`components/SectionPdfVectors`): filters, applied live.
  While it is open the kept paths are drawn in pink over the page
  (`components/LayerPdfVectorsPreview`, one canvas) and the image is faded
  (« Opacité de l'image »).
  - presets « Traits foncés » (default) / « Tout »;
  - kinds: strokes, fills, dark colours only;
  - line width range and minimal size, in millimetres on the sheet;
  - colours of the page (30 most used) and layers of the PDF (optional
    content groups), each with its number of paths. The layers hidden in the
    PDF start unchecked.
- Switch **Ajouter les vecteurs au fond de plan** (off by default): when on,
  « Ajouter » joins to the new base map the kept vectors **of its crop**, as
  filtered at that moment (the card of the base map shows their number).
  Each added base map has its own snapshot: filters can change between two
  crops of the same page.
- « Un fond de plan par page »: every page gets the vectors its content
  keeps with the current filters (colours and layers match by name).

State: `baseMapCreator` slice (`leftTab`, `vectorsEnabled`, `vectorFilters`,
`vectorPreviewImageOpacity`), reset when the dialog closes.

## What is stored

`useCreateBaseMaps` writes the pack with the other files of the base map and
the provenance:

```
baseMap.pdf = {
  layers: [{ name, initiallyHidden, count }],  // layers of the PDF
  vectors: { fileName },                        // the pack (db.files)
  filters,                                      // what was kept of the page
  objectCount,
}
```

`pdf` is one of `VECTOR_IMPORT_PROVENANCE_KEYS`: the vectors button and the
layers menu of the base maps list, the brush options and the Krto zip treat
the base map like a DXF / SVG import. The page itself (resource, page, crop,
rotation, dpi) stays in `createdFrom`.

Pack coordinates are the pixels of the base map image: page points of the
rotated page, minus the crop origin, times `dpi / 72`. With a plan scale
(« Echelle 1 : n ») the line widths are real-world widths, else hairlines.

**Régénérer depuis le PDF** (`regenerateBaseMapFromPdfPageService`) rebuilds
the pack for the new crop / dpi from the stored `filters`, in the same
transaction as the image. The indexes of the vectors change: the
`createdFromVectorId` tags of annotations already painted from them no
longer prevent painting the same vector again.

## Extraction

`services/pdfPageVectorsService.loadPdfPageVectors` walks the operator list
of the page (`page.getOperatorList()`, pdf.js v5) with
`utils/extractPdfPageVectors` (pure, node-tested):

- every path is one `constructPath` operator `[paintOp, [Float32Array],
  minMax]`, the buffer being draw codes (0 moveTo, 1 lineTo, 2 curveTo,
  3 closePath) followed by their coordinates; curves are sampled;
- kept: what is stroked and / or filled with a plain colour. Left out:
  clipping paths, patterns and shadings, text, images — the image carries
  them;
- graphics state followed: transforms, forms (blocks), line width, colours
  (`[r, g, b]` whatever the colour space), optional content (layers);
- coordinates: viewport frame at scale 1 with the ABSOLUTE rotation of
  `createdFrom.rotation` (page points, Y down).

A stroked path that comes back to its first point is stored as a **closed
line**: CAD exports draw the outline of a room or of a hatched zone that way
(the hatching itself being loose segments). The brush reads a closed line as
a surface (see « Pinceau » in [SVG_IMPORT.md](SVG_IMPORT.md)).

CAD exports also draw most lines as one two-point path per segment. The
open lines meeting **end to end** (same layer, colour and width, nothing
else ending there) are chained into one line (`chainLineObjects`), closed
when the chain comes back on its start: the « contour » edge scope of the
brush then follows the whole wall, and more outlines become surfaces. A
chain stops at a junction of three lines or more.

`utils/filterPdfVectorPaths` applies the filters,
`utils/buildPdfVectorDrawing` cuts what is kept to the crop (lines are split,
surfaces clipped) and groups the subpaths of a fill into contour + holes,
`utils/buildPdfVectorPack` writes the pack.

## Limits

- 250 000 objects / 2 000 000 points per base map; beyond, the base map is
  added without vectors (toaster) — tighten the filters or the crop.
- A line width of 0 in the PDF (thinnest device line, usual in CAD exports)
  is a hairline.
- Text is not vectorized, unless the PDF draws it as outlines (then filter
  it out with the minimal size or by layer).
- Dash patterns are ignored: a dashed line is a continuous vector.
- Fills with more than 60 subpaths are not nested into contour + holes.
- Segments that cross or meet in a T without sharing an end point are not
  chained: use the hover detection (S) for such outlines. Closed lines lying inside
  another one are not its holes.
