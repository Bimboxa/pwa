import { useCallback, useSyncExternalStore } from "react";

import buildBusinessObjectsLibraryFromListing from "../utils/buildBusinessObjectsLibraryFromListing";

// ---------------------------------------------------------------------------
// useFavoriteBusinessObjectListings — favorite business-object listings: a
// copy of a listing + its rows (a library, see
// buildBusinessObjectsLibraryFromListing), kept in localStorage so the list
// can be re-created in any project (« Mes favoris » of
// DialogCreateBusinessObjectListing). Keyed by `sourceListingId`.
// Same mechanics as the annotation listings favorites
// (Features/listings/hooks/useFavoriteListings): one module-level store
// shared by every component (useSyncExternalStore).
// ---------------------------------------------------------------------------

const STORAGE_KEY = "favoriteBusinessObjectListings";

function readFavorites() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFavorites(favorites) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
  } catch {
    // quota / private mode: keep the in-memory copy
  }
}

// store

let favoritesCache = readFavorites();
const listeners = new Set();

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return favoritesCache;
}

function setFavorites(updater) {
  favoritesCache = updater(favoritesCache);
  writeFavorites(favoritesCache);
  listeners.forEach((listener) => listener());
}

export default function useFavoriteBusinessObjectListings() {
  const favoriteListings = useSyncExternalStore(subscribe, getSnapshot);

  const isFavorite = useCallback(
    (listingId) =>
      favoriteListings.some((f) => f.sourceListingId === listingId),
    [favoriteListings]
  );

  // adds, or refreshes, the favorite of a listing
  const addFavorite = useCallback(({ listing, businessObjects }) => {
    const favorite = buildBusinessObjectsLibraryFromListing({
      listing,
      businessObjects,
    });
    setFavorites((prev) => [
      ...prev.filter((f) => f.sourceListingId !== listing.id),
      favorite,
    ]);
  }, []);

  const removeFavorite = useCallback((listingId) => {
    setFavorites((prev) => prev.filter((f) => f.sourceListingId !== listingId));
  }, []);

  return { favoriteListings, isFavorite, addFavorite, removeFavorite };
}
