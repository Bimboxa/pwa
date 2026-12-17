import db from "App/db/db";

import { decodeVectorPack } from "../utils/vectorPack.js";
import { buildVectorPackIndex } from "../utils/vectorPackIndex.js";

// The single reader of the vector packs (utils/vectorPack.js): one decoded
// pack per file, shared by the 2D editor, the 3D editor, the base maps grid,
// the brush and the hover detection. A pack file is immutable (a new import
// writes a new file), so the cache is keyed by its db.files key.

const MAX_CACHED_PACKS = 12;
const packByFileName = new Map(); // fileName → Promise<pack | null>
const indexByPack = new WeakMap();

// Resolves to the decoded pack, or null when the file is missing/unreadable.
export function loadVectorPack(fileName) {
  if (!fileName) return Promise.resolve(null);
  let promise = packByFileName.get(fileName);
  if (promise) {
    // most recently used last
    packByFileName.delete(fileName);
    packByFileName.set(fileName, promise);
    return promise;
  }
  promise = db.files
    .get(fileName)
    .then((row) => {
      if (!row?.fileArrayBuffer) {
        packByFileName.delete(fileName);
        return null;
      }
      const pack = decodeVectorPack(row.fileArrayBuffer);
      pack.fileName = fileName;
      return pack;
    })
    .catch((error) => {
      console.warn("[vectorPack] unreadable pack", fileName, error);
      packByFileName.delete(fileName);
      return null;
    });
  packByFileName.set(fileName, promise);
  while (packByFileName.size > MAX_CACHED_PACKS)
    packByFileName.delete(packByFileName.keys().next().value);
  return promise;
}

// Spatial index of a pack, built on first use (pointer queries only).
export function getVectorPackIndex(pack) {
  let index = indexByPack.get(pack);
  if (!index) {
    index = buildVectorPackIndex(pack);
    indexByPack.set(pack, index);
  }
  return index;
}
