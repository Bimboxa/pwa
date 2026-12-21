import { useLiveQuery } from "dexie-react-hooks";

import { listBaseMapFavorites } from "../services/baseMapFavoritesDb";

// Favorite base maps of the device (light rows, newest first) — live: a
// favorite added / renamed / removed anywhere (other tab included) shows at
// once. `undefined` while the first read is pending.
export default function useBaseMapFavorites() {
  return useLiveQuery(() => listBaseMapFavorites(), []);
}
