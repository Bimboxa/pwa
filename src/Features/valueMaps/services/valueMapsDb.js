import Dexie from "dexie";

// Value maps ("cartes de valeurs"): a triangle mesh laid on a base map, with
// one value per node for each field of its listing (Features/valueMaps).
//
//   valueMaps: {
//     id: `${listingId}:${baseMapId}`,   // one map per listing and base map
//     projectId, scopeId, listingId, baseMapId,
//     nodes: Float32Array,       // x0, y0, x1, y1… METERS, base map frame
//     triangles: Uint32Array,    // 3 node indices per triangle
//     values: { [fieldKey]: { [variantKey]: Float32Array } },  // per node
//     updatedAt (ISO)
//   }
//
// First version: kept in a SEPARATE IndexedDB database, like the plugins'
// documents (Features/plugins/services/pluginStorageService), so the main
// schema (App/db/db.js) is untouched — no version bump shared with the other
// branches. Consequence: the maps are local to the browser, neither synced
// nor shipped in the Krto zip; they are derived data, recomputed by the
// procedure that produced them. Moving them to a table of the main database
// is the follow-up once the model is validated.
const valueMapsDb = new Dexie("krto-value-maps");

valueMapsDb.version(1).stores({
  valueMaps: "id,scopeId,listingId",
});

export default valueMapsDb;

export const getValueMapId = ({ listingId, baseMapId }) =>
  `${listingId}:${baseMapId}`;

export async function getValueMapsOfListings(listingIds) {
  if (!listingIds?.length) return [];
  return valueMapsDb.valueMaps.where("listingId").anyOf(listingIds).toArray();
}

// Replaces the WHOLE set of maps of a listing (an empty list clears it).
export async function setListingValueMaps({
  projectId,
  scopeId,
  listingId,
  maps,
}) {
  if (!listingId) throw new Error("No value map listing");
  const updatedAt = new Date().toISOString();
  const rows = (maps ?? []).map((map) => ({
    id: getValueMapId({ listingId, baseMapId: map.baseMapId }),
    projectId,
    scopeId,
    listingId,
    baseMapId: map.baseMapId,
    nodes: map.nodes,
    triangles: map.triangles,
    values: map.values,
    updatedAt,
  }));
  let removed = 0;
  await valueMapsDb.transaction("rw", valueMapsDb.valueMaps, async () => {
    removed = await valueMapsDb.valueMaps
      .where("listingId")
      .equals(listingId)
      .delete();
    if (rows.length) await valueMapsDb.valueMaps.bulkPut(rows);
  });
  return { stored: rows.length, removed };
}
