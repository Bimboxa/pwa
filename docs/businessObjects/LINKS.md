# Business objects ↔ annotations: links, link tools, legend

Which annotations feed a business object (a quantity), how the user defines
it, and how the editors show it.

## The three links

From the widest to the most precise. Each has an inclusion and an exclusion
flavour.

| Tool | Inclusion | Exclusion | Storage |
|---|---|---|---|
| **Gabarit** (template) | every annotation of the template in the scope, present and future | removes the template link | `businessObject.linkedTemplateIds` |
| **Annotation** | the clicked annotation | takes the annotation out of a template link | `db.relsBusinessObjectAnnotation` / `businessObject.excludedAnnotationIds` |
| **Pinceau** (brush: face / edge) | ONE face or edge of an annotation | takes one face or edge out of an annotation that feeds the object | `db.meshPaints` rows (see below) |

Precedence: **the most precise link wins**.

- An included part counts only while its host annotation does not already feed
  the object as a whole (by annotation or by template) — otherwise it is
  already counted.
- An excluded part is subtracted only while its host does feed the object.
- A FACE counts for its surface, an EDGE for its length, never for a unit
  count. A custom formula of the host's template applies to the part (`S` /
  `L` of the part alone); a constant formula is left untouched.

Resolvers: `utils/resolveBusinessObjectAnnotationLinks.js` (whole annotations),
`utils/businessObjectPartLinks.js` (parts: `getEffectivePartLinks`),
`utils/computeBusinessObjectQties.js` (quantities, `partLinks` argument).

## Part links ("Lien par partie")

A part link is a `db.meshPaints` row **without a painting template**:

```js
{
  annotationTemplateId: null,
  listingId,            // listing of the OBJECT
  businessObjectId,
  linkMode: "INCLUDE" | "EXCLUDE",
  hostAnnotationId, baseMapId,
  partType: "FACE" | "EDGE",
  geometry,             // meshPaints stored form (see meshPaintFrame.js)
  hostPart,             // only for a part picked in 2D
  sync,
}
```

Why `db.meshPaints` rather than a table of its own: the table already carries
everything a geometric reference to a part needs — re-sync on the host, base
map re-framing, transforms, splits, undo, deletion with the host, Krto export
remap. Template-less rows are invisible to the template brush:
`resolveMeshPaints` drops them, and `getScopePaintRowsOfBaseMap` leaves them
out of the paint toggle. Unlike a paint, several objects can link the same
part: only the object's own rows are matched on a click.

### Are faces / edges indexed?

| Part | Identity | Stable? |
|---|---|---|
| 2D segment (contour, opening) | ids of its two points | yes |
| 2D inner line | `innerLine.id` / ids of its ends | yes |
| 2D zone (face delimited by contour, openings, inner lines) | ids of its vertices (`getZoneKey`) | yes, until a corner is added / removed |
| 3D face / edge (extrusion, mesh3d, GLB…) | **none** — renumbered on every rebuild | no |

Hence two kinds of rows:

- **picked in 3D** — a geometric snapshot `[nx, ny, zAbs]`, re-synced on its
  host by the 3D editor like a painted part (`useMeshPaintsResync`); a part the
  re-sync cannot find again is `ORPHAN`;
- **picked in 2D** — `hostPart` = the `Features/hostParts` descriptor + `key`
  (`utils/businessObjectHostPartLinks.js`). The part is measured on the live
  geometry of its host, found by point ids; a stale key (vertex inserted, ids
  renewed by a Krto import) falls back on the descriptor's snapshot. The 3D
  re-sync skips these rows.

An orphan part is listed "à vérifier" in the object's panel and not counted.

### Limits (v1)

- A part picked in 2D is drawn by the 2D editor, a part picked in 3D by the 3D
  editor; both feed the quantities.
- The same physical face linked once in 2D and once in 3D is counted twice.
- Stacked parts of several objects on one face are drawn one over the other
  (no colour mix, unlike whole annotations in the legend).
- Duplicating a scope does not copy the part links.

## Link tools (UI)

- `components/MenuBusinessObjectLinkTools.jsx` — "Relier" button of the
  Quantités tab: 3 tools × include / exclude.
- `components/PopperLinkBusinessObjectHelper.jsx` — helper of the picking
  mode: tool, flavour, Faces / Arêtes of the brush.
- State: `businessObjects.linkingBusinessObjectId`, `linkingMode`
  (`LINK` | `EXCLUDE`), `linkingByTemplate`, `linkingPartType`
  (`FACE` | `EDGE` | null) — read through `utils/linkToolSelectors.js`.
- Brush, 3D: `hooks/useBusinessObjectLinkBrushPointerHandlers.js` (picking of
  `meshPaint/services/meshBrushPick`), write
  `services/toggleBusinessObjectPartLinkService.js`.
- Brush, 2D: hover `components/BusinessObjectPartLinksLayer2d.jsx`
  (`HostPartHoverLayer`), click `InteractionLayer` →
  `services/pickHostPartForBusinessObjectLinkService.js`, write
  `services/toggleBusinessObjectHostPartLinkService.js`.
- Panel: `components/SectionBusinessObjectPartLinks.jsx`.

## Legend

Objects of a listing whose type has the `legendStyle` feature carry a colour
and a fill type (`Features/legend/constants/legendFillTypes.js`: solid,
hatchings, grids of `+` / `-` / `*`).

`viewers.legendListingId` (bottom bar `SelectorLegendMode`, per scope) picks
the listing whose styles replace the annotations' own colours:

- `hooks/useBusinessObjectLegendIndex.js` + `utils/applyBusinessObjectLegend.js`
  — display pass of the 2D and 3D editors. An annotation feeding several
  objects takes the superposition of their styles (`blendLegendLayers`: mixed
  colour, stacked patterns); the ones feeding none follow
  `viewers.soloDimStyle` (light grey / outline / hidden).
- Linked parts are drawn over their host in the object's colour, excluded
  parts in grey (`hooks/useDisplayedBusinessObjectPartLinks.js`).

## Libraries and favorites of business-object listings

A business-object listing (quantities, ouvrages, tasks…) can be created from
three starting points, chosen in `DialogCreateBusinessObjectListing`:

| Starting point   | Source                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| « Liste vide »   | nothing: the listing alone                                                                                  |
| « Bibliothèque » | org registry `src/Data/<org>/businessObjectsLibraries.js` → `appConfig.businessObjectsLibraries`            |
| « Mes favoris »  | « Ajouter aux favoris » in the "..." menu of a listing → localStorage (`useFavoriteBusinessObjectListings`) |

Libraries and favorites share one shape (documented next to
`BUSINESS_OBJECTS_LIBRARIES_LOADERS` in
`src/Features/appConfig/utils/resolveAppConfig.js`) and one creation path
(`useCreateBusinessObjectListingFromLibrary`):

1. the listing is created with the type of the library (`typeKey`);
2. the rows are built by `buildBusinessObjectRowsFromLibrary` (tree through
   `ref` / `parentRef`, unit, tag links);
3. the tag links are applied once with `syncBusinessObjectsTagLinksService`
   against the annotation templates of the scope — same rule as « Mettre à
   jour les liens ».

A library never carries template links: template ids belong to one project.
The link to the annotation templates goes through the **tags** only
(`tagLinks` → `annotationTemplate.mappingCategories`), so a library row is
linked to every template of the Krto carrying its tag, whatever the
annotation templates library the template comes from. Templates added after
the list was created are picked up by « Mettre à jour les liens ».

A favorite is a snapshot (`buildBusinessObjectsLibraryFromListing`): label,
title flag, unit, code, description, color and tag links of each row. Rows
linked by template or by annotation only (no tag) come back unlinked.

Only the libraries / favorites of the type of the list being created are
offered (a library without `typeKey` is a STANDARD one).
