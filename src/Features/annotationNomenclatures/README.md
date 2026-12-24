# Annotation nomenclatures (`src/Features/annotationNomenclatures`)

A nomenclature lists the parts of a drawing: a table (item number,
designation, free columns) and numbered discs pointing at the annotations.
2D editor only. Named `annotationNomenclatures` because `Features/nomenclatures`
already exists (categories of the entity forms).

## Model

No new annotation type, no new table:

- **Nomenclature** = a `TABLE` annotation (`Features/tableAnnotations`)
  carrying `nomenclature: { items: [{ rowId, key }] }`. Columns are read by
  **position**: the first one is the item number, the second one the
  designation (name of the annotation template); the others are free and
  edited in the table editor. `key` names what a row describes:
  `T:<annotationTemplateId>`, or `A:<annotationId>` for an annotation without
  template — every annotation of a template shares the row, so the number.
- **Item** = a `LABEL` annotation carrying `isNomenclatureItem: true`,
  `nomenclatureId`, `nomenclatureRowId`, `targetAnnotationId`, `pointerStyle`
  (`ARROW` | `DOT`). Same inline `targetPoint` / `labelPoint` storage, so the
  whole LABEL drag pipeline applies: `LABEL_BOX` moves the disc alone (the
  pointer stays), `TARGET` the pointer alone, `LINK` both. It lives where its
  nomenclature lives (base map, scope, listing, layer).

The number shown by a disc is the text of the first column of its row, read
at display time (`applyNomenclatureDisplay`, in `MainMapEditorV3`): editing
the number in the table renumbers the discs. `label` keeps the number given
at creation as a fallback for the hosts without that pass.

## Commands (commands toolbar, section « Nomenclatures »)

| Key                     | What it does                                                   |
| ----------------------- | -------------------------------------------------------------- |
| `CREATE_NOMENCLATURE`   | templateless table draw with the two columns + the flag        |
| `ADD_NOMENCLATURE_ITEM` | arms `enabledDrawingMode === NOMENCLATURE_ITEM` (toggle)       |
| `TOGGLE_NOMENCLATURES`  | session view toggle (`annotationNomenclatures.showNomenclatures`) |

« Ajouter un item » adds to the selected nomenclature (or the one of the
selected item), else the last used one, else the last drawn one of the base
map (`resolveActiveNomenclature`).

## « Ajouter un item »: two clicks

`NomenclatureItemLayer` (mounted in `StaticMapContent`) owns the gesture;
`InteractionLayer` only forwards the clicks and Escape through
`utils/nomenclatureItemStore.js`.

1. The annotation under the cursor glows (CSS `drop-shadow` set on its DOM
   node, whatever its geometry). The click picks it: the pointed spot, and
   through its template the row of the nomenclature.
2. The disc follows the cursor with its number; its axes snap on the discs
   already placed (8 screen px, Shift bypasses), the crosshair shows the
   snapped axes. The click places it (`addNomenclatureItemService`: the row
   is created when missing, table + item in one transaction).

The mode stays armed. Escape cancels the pending first click, then leaves.

## Editing an item

Selected, the disc and the pointer are dragged apart. A disc drag is
constrained by `createNomenclatureItemDragConstraint` (same axis snap, same
crosshair). The leader always has one break point: a horizontal part leaving
the disc on the side of the target, then a straight line
(`getNomenclatureLeaderGeometry` — computed, never stored). The pointer style
is edited in the properties panel (`FieldAnnotationNomenclatureItem`).

Sizes are page points of the print zone, like the table
(`constants/nomenclatureConstants.js`).

## Placement preview

While « Créer une nomenclature » is armed, the table follows the cursor at
its real size, top-left corner on the cursor (`TableDraftGhostLayer` of
Features/tableAnnotations — shared with the plain « Tableau » command).

## Links kept in sync

- **Designation ← source label.** `useNomenclaturesSync` (mounted once in
  `MainAppLayout` through `NomenclaturesSync`, same design as
  `useHostPartsSync`) watches the nomenclatures of the project and rewrites
  the designation of a row when its source is renamed: the annotation
  template (`T:` key) or the annotation itself (`A:` key). Each entry of
  `nomenclature.items` remembers the label last written (`label`), so a
  designation retyped in the table holds until the source is renamed again
  (`utils/planNomenclatureSync.js`, pure). Written without undo entry.
- **Number ← item.** The « Repère » field of an item writes the number cell
  of its row (`setNomenclatureRowNumberService`): the table stays the only
  place the number lives.
- **Deletion.** `collectNomenclatureItemsToDelete` is called by
  `useDeleteAnnotations` / `useDeleteAnnotation`: the items of a deleted
  nomenclature, and the items pointing at a deleted annotation
  (`targetAnnotationId`), go with it — same undo group.
  A row left without any item is removed from the table in the same
  write (`collectNomenclatureRowRemovals`, `utils/removeNomenclatureRows.js`);
  the other rows keep their numbers.

## Not done

- Deleting a row of the table leaves its discs with an empty number.
- A disc does not follow its target annotation when that one is moved.
- Moving the first two columns changes what the discs read (positional rule).
- No 3D, no vector drawing in the PDF / DXF exports (an item exports as the
  LABEL it is).
