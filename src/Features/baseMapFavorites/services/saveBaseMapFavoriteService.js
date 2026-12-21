import { nanoid } from "@reduxjs/toolkit";

import buildBaseMapFavoriteSnapshot from "./buildBaseMapFavoriteSnapshot";
import {
  getBaseMapFavoriteBySourceId,
  putBaseMapFavorite,
} from "./baseMapFavoritesDb";

/**
 * Adds a base map to the favorites, or updates the favorite already taken
 * from it (one favorite per source base map): the snapshot is rebuilt from
 * the project database and replaces the previous one as a whole.
 *
 * @returns {Promise<Object|null>} the favorite row, null when the base map
 *   cannot be a favorite
 */
export default async function saveBaseMapFavoriteService({
  baseMapId,
  name,
  scopeId,
  visibleAnnotationIds,
  hiddenAnnotationIds,
}) {
  const snapshot = await buildBaseMapFavoriteSnapshot({
    baseMapId,
    scopeId,
    visibleAnnotationIds,
    hiddenAnnotationIds,
  });
  if (!snapshot) return null;

  const existing = await getBaseMapFavoriteBySourceId(baseMapId);
  const now = new Date().toISOString();
  const { thumbnail, ...payload } = snapshot;

  const favorite = {
    id: existing?.id ?? nanoid(),
    name: name?.trim() || existing?.name || snapshot.baseMap.name || "",
    sourceBaseMapId: baseMapId,
    sourceProjectId: snapshot.baseMap.projectId ?? null,
    thumbnail,
    counts: {
      annotations: snapshot.annotations.filter(
        (a) => !a.isBaseMapAnnotation && !a.isOffsetZone && !a.isScaleSegment
      ).length,
      annotationTemplates: snapshot.annotationTemplates.length,
      listings: snapshot.listings.length,
    },
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await putBaseMapFavorite({ favorite, snapshot: payload });
  return favorite;
}
