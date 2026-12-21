# Favorite base maps

Feature folder: `src/Features/baseMapFavorites`.

A favorite is a copy of a base map **with its displayed annotations and the
annotation listings / templates they come from**, kept on the device so a new
base map can be created from it in any project.

## Storage

Separate Dexie database `krto-favorite-base-maps`
(`services/baseMapFavoritesDb.js`), deliberately out of `appDB`: a favorite is
not project data. It never ships in a Krto zip, a project export or a sync,
and it survives the deletion of its source project.

- `favorites`: light rows listed by the UI — `{id, name, sourceBaseMapId,
  sourceProjectId, thumbnail, counts, createdAt, updatedAt}`.
- `payloads`: `{id, snapshot}` — the source rows as read from `appDB` (ids
  untouched), image files included.

One favorite per source base map (`sourceBaseMapId`).

## Adding / updating — the heart command

Command `FAVORITE_BASE_MAP` (`commandsToolbar/commands/favoriteBaseMap`), last
entry of the « Fond de plan » section, 2D and 3D editors, « Dessin » and
« Fonds de plan » modules. Not tagged `DRAWING_COMMAND`.

- First press: `DialogBaseMapFavorite` names the favorite.
- Next presses on the same base map (filled heart): the dialog updates the
  favorite with the current content, or removes it.

What is saved (`services/buildBaseMapFavoriteSnapshot.js`):

- the base map record, all its versions and their image files;
- the annotations of the base map that are **displayed**: the ids come from
  the toolbar's own `useAnnotationsV2` list (hidden listings / templates /
  layers left out), minus the « Masquer l'annotation » registry;
- their points, per-base-map layers, relations (mesh cells, subtractions,
  openings, mapping categories) and painted mesh parts;
- the annotation listings (`LOCATED_ENTITY`) of those annotations, with **all**
  their templates.

Left out: business objects, comments, entities, blocks (`BLOCK_INSTANCE`,
BLOCK templates), section marks (`BASE_MAP_LINK`). A templateless annotation
bound to a business-objects listing comes back as a scope-level one.

Same eligibility as the base map duplication (`canDuplicateBaseMap`): no
detail / blocks / photo / orthophoto / reconstruction / 3D scene / scan base
map.

## Creating a base map from a favorite

« Favoris » card of the base map creation section
(`SectionCreateBaseMapFullscreen`), shown once the device has a favorite →
`DialogCreateBaseMapFromFavorite` (rename in place, remove, « Créer »).

`services/createBaseMapFromFavoriteService.js` builds every row in memory with
fresh ids (the remap helpers of `duplicateBaseMapService` /
`duplicateScopeService`), then writes them in **one Dexie transaction**
(`withSystemWrite` + `withoutUndo`): the liveQueries re-run once. The dialog
then dispatches each update trigger once and calls `notifyLocalChange()`.

- The base map goes to the selected base maps folder, at the 3D position /
  orientation of the source base map.
- **New annotation listings** are always created in the selected scope, ranked
  after the existing ones (no merge with a listing of the same name).
- Points carry the target `scopeId` explicitly (the creating hook does not
  stamp it under `withSystemWrite`).
- Not undoable: delete the base map and the listings instead.
