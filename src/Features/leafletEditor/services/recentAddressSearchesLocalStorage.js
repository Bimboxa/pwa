const KEY = "recentAddressSearches";
const MAX_COUNT = 5;

// Last addresses picked in the address search field, most recent first:
// [{label, city, postcode, coordinates: [lng, lat]}]. Kept per device so a
// recent search flies straight to its stored coordinates, with no new
// geocoding request.

export function loadRecentAddressSearchesFromLocalStorage() {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item?.label && Array.isArray(item.coordinates)
    );
  } catch {
    return [];
  }
}

// Puts the address first, dedupes on label, keeps the last MAX_COUNT.
// Returns the new list.
export function storeRecentAddressSearchInLocalStorage(address) {
  const { label, city, postcode, coordinates } = address ?? {};
  const current = loadRecentAddressSearchesFromLocalStorage();
  if (!label || !Array.isArray(coordinates)) return current;

  const next = [
    { label, city, postcode, coordinates },
    ...current.filter((item) => item.label !== label),
  ].slice(0, MAX_COUNT);

  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full / unavailable: the list still works for this session
  }
  return next;
}
