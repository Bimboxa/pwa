# « Plan de repérage » file

One file holding a base map **and the annotations drawn on it**: exported
from a scope, loaded back as a new base map of any scope.

Code: `src/Features/baseMapShare/`.

## Format

A `.zip`:

```
plan_reperage_<name>.zip
├── project_data.json   # Dexie export (formatName "dexie"), filtered
└── images/             # the files of db.files, by fileName
```

`project_data.json` is an extract of the database, not a format of its own:
the rows are the app's rows, so every annotation type and every field
survives without a mapping to maintain. It carries:

| Table                 | Rows                                                      |
| --------------------- | --------------------------------------------------------- |
| `baseMaps`            | the base map                                              |
| `baseMapVersions`     | its active version (all of them on request)               |
| `annotations`         | the annotations of the base map in the scope              |
| `points`              | every point those annotations refer to                    |
| `annotationTemplates` | the templates of those annotations                        |
| `listings`            | the folder of the base map, the listings of the templates |
| `layers`              | the layers of the base map                                |
| `relAnnotation*`      | subtractions, mesh cells, openings — both ends exported   |
| `files`               | pictures of the base map and of the annotations           |

A **white page** base map has no file (`docs/baseMaps/WHITE_PAGE_BASE_MAPS.md`):
the zip then holds no `images/` entry, only rows.

Annotations drawn without a template (`isTemplateless` + `scopeId`, no
listing) travel as they are: a file made only of them adds no listing and no
template to the scope it is loaded in.

## Export

Export tool (right panel) → « Plan de repérage » card
(`SectionReperagePlanExport`), module Dessin, 2D editor: the active base map
and all its annotations in the scope (hidden templates included).
`createBaseMapShareZip({ baseMapId, annotationIds, filePrefix })`.

The « Partage » card of the scope properties writes the same file.

## Load

« Nouveau fond de plan » → « Plan de repérage » card, or a `.zip` dropped on
the drop zone (`SectionCreateBaseMapFullscreen` → `loadBaseMapShareZip`).

- Every row gets a new id; `projectId` / `scopeId` become the opened ones.
- The base map lands in the folder picked in the section (the folder row of
  the file is dropped).
- References between rows are rewritten wherever they sit
  (`utils/remapIdReferences.js`): point refs, links between annotations
  (nomenclature ↔ items, `A:<annotationId>` / `T:<templateId>` row keys),
  ends of the relation rows.
- The loaded base map becomes the displayed one.

Refused (`BASE_MAP_SHARE_ERROR.INVALID_FILE`): a zip without
`project_data.json`, without base map, or holding `projects` / `scopes` rows
(a whole project export).

## Not carried

- Listings and templates are always created anew: loading the same file
  twice gives two listings of the same name.
- Business objects, zones, phases, mapping categories and 3D paints linked
  to the annotations.
- The point cloud / 3D scene assets of a base map (`scene3dAssets`).

## Building a file outside the app

`.claude/skills/krto-init/scripts/build_reperage_plan_zip.mjs` writes one
from a drawing described in code (white page A3, scope-level annotations,
nomenclatures). It imports the app's pure utils, hence the bundling step
given in its header.
