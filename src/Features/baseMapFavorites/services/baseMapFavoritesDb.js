import Dexie from "dexie";

// ---------------------------------------------------------------------------
// Favorite base maps store — LOCAL to the device, deliberately out of the
// project database (appDB): a favorite is not project data, it never ships in
// a Krto zip, a project export or a sync, and it survives the deletion of the
// project it was taken from.
//   favorites: {id, name, sourceBaseMapId, sourceProjectId, thumbnail,
//     counts: {annotations, annotationTemplates, listings},
//     createdAt, updatedAt} — light rows, listed by the UI
//   payloads: {id (= favorite id), snapshot} — the heavy part (image files
//     included), read only when a base map is created from the favorite.
//     Snapshot shape: buildBaseMapFavoriteSnapshot.
// One favorite per source base map (`sourceBaseMapId`): pressing the heart
// again on the same base map updates it.
// ---------------------------------------------------------------------------

const favoritesDb = new Dexie("krto-favorite-base-maps");
favoritesDb.version(1).stores({
  favorites: "id,sourceBaseMapId,updatedAt",
  payloads: "id",
});

export function listBaseMapFavorites() {
  return favoritesDb.favorites.orderBy("updatedAt").reverse().toArray();
}

export function getBaseMapFavoriteBySourceId(sourceBaseMapId) {
  if (!sourceBaseMapId) return Promise.resolve(null);
  return favoritesDb.favorites
    .where("sourceBaseMapId")
    .equals(sourceBaseMapId)
    .first()
    .then((row) => row ?? null);
}

export async function getBaseMapFavoriteSnapshot(favoriteId) {
  return (await favoritesDb.payloads.get(favoriteId))?.snapshot ?? null;
}

// Meta row + payload written together: a favorite is never listed without
// its snapshot.
export function putBaseMapFavorite({ favorite, snapshot }) {
  return favoritesDb.transaction(
    "rw",
    favoritesDb.favorites,
    favoritesDb.payloads,
    async () => {
      await favoritesDb.favorites.put(favorite);
      await favoritesDb.payloads.put({ id: favorite.id, snapshot });
    }
  );
}

export function renameBaseMapFavorite(favoriteId, name) {
  const cleanName = name?.trim();
  if (!cleanName) return Promise.resolve();
  return favoritesDb.favorites.update(favoriteId, { name: cleanName });
}

export function deleteBaseMapFavorite(favoriteId) {
  return favoritesDb.transaction(
    "rw",
    favoritesDb.favorites,
    favoritesDb.payloads,
    async () => {
      await favoritesDb.favorites.delete(favoriteId);
      await favoritesDb.payloads.delete(favoriteId);
    }
  );
}

export default favoritesDb;
