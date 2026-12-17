# Vector pack

The vectors imported with a base map (DXF, SVG, vectors of a PDF page — see
[PDF_VECTORS.md](PDF_VECTORS.md)) are **not annotations**. A
drawing easily holds tens of thousands of them: as rows they would cost one
`db.annotations` row, several `db.points` rows, one React node and one 3D
object each. They are stored as ONE binary file of the base map — the pack —
and every consumer goes through the same reader.

Code: `src/Features/vectorImport/`.

## Storage

- Written by the import (`useCreateBaseMapFromVectorDrawing` →
  `utils/vectorPack.js` `buildVectorPack`) in the same transaction as the
  base map, as a `db.files` row (`*.kvec`, listing of the base map).
- Referenced by the provenance of the base map:
  `baseMap.<dxf|svg|pdf>.vectors = { fileName }`
  (`getBaseMapVectorPackFileName(baseMap)`). Nested `fileName` references are
  followed by the Krto zip (export filter + id remap): the pack ships with
  the base map.
- Immutable: a new import writes a new file.

Layout (little endian, see the header of `utils/vectorPack.js`): a JSON
header — frame size, layer names, deduplicated styles, texts — then typed
arrays: `coords` (Float32 pixels of the pack frame, i.e. the reference image
of the base map), `ringStart`, `objectRing`, `objectLayer`, `objectStyle`,
`objectFlags`. An object is a line (one ring, open or closed) or a filled
surface (contour + holes). A path that comes back to its first point is
stored closed, without the repeated point.

## Reader

`services/vectorPackStore.js`: `loadVectorPack(fileName)` decodes a file once
(typed-array views on the stored buffer, small LRU of packs) and
`getVectorPackIndex(pack)` builds its spatial index on first use
(`utils/vectorPackIndex.js`: uniform grid of segments).
`hooks/useBaseMapVectorPack(baseMap)` is the React entry.

| Consumer | How |
| --- | --- |
| 2D editor, base maps grid | `components/LayerBaseMapVectors`: one SVG `<path>` per layer × style × tile (`utils/getVectorPackSvgBuckets`), pointer-inert. Hidden layers = paths skipped. |
| 3D editor | `threedEditor/js/utilsImagesManager/attachVectorPackToBaseMapGroup` (hook `useAutoLoadBaseMapVectorsInThreedEditor`): per layer, one `LineSegments` and one `Mesh` per fill opacity, in the base map group. Hairlines only, no texts. Hidden layers = groups hidden. |
| Brush (2D) | `hooks/useBaseMapVectorPicker` → `pick(point, radius)`: nearest segment within the radius, else the topmost filled surface holding the point. |
| Drawing snap (2D) | same picker → `pickVertex(point, radius)`: the nearest vertex. `InteractionLayer.withBaseMapVectorVertexSnap` turns it into an id-less VERTEX snap (new point independent), while drawing and while dragging a vertex; a vertex of an annotation keeps the priority. |
| Hover detection (S) | same picker → `getDetectionAnnotations(point, count)`: the segments around the cursor as thin two-point lines. |
| « Ligne auto » | same picker → `getSegments(rect)`: the segments of a zone (or all of them), read as walls by `utils/detectAutoLines`. See [`AUTO_LINE.md`](AUTO_LINE.md). |

Visibility (vectors button, layers menu of the base maps list) is read from
Redux by each consumer; a hidden pack is not even loaded.

## Rules

- Never write the vectors as annotations again, and never add a per-vector
  node / object to an editor: add a query to the index instead.
- The pack frame is the reference image of the base map (`refWidth` /
  `refHeight`); consumers scale if the two ever differ.
- Per-object provenance of the source file (DXF handle, SVG element id) is
  not kept.
