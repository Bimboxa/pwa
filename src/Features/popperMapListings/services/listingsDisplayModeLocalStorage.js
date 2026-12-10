const KEY = "listingsDisplayMode";

// User preference for the display mode of the listings (see
// ToggleListingsDisplayMode): "COLLAPSED" | "EXPANDED" | "COMPACT".
// Default COMPACT until the user picks another mode.

export const LISTINGS_DISPLAY_MODES = ["COLLAPSED", "EXPANDED", "COMPACT"];
export const DEFAULT_LISTINGS_DISPLAY_MODE = "COMPACT";

export function loadListingsDisplayModeFromLocalStorage() {
  try {
    const mode = localStorage.getItem(KEY);
    return LISTINGS_DISPLAY_MODES.includes(mode)
      ? mode
      : DEFAULT_LISTINGS_DISPLAY_MODE;
  } catch {
    return DEFAULT_LISTINGS_DISPLAY_MODE;
  }
}

export function storeListingsDisplayModeInLocalStorage(mode) {
  if (!LISTINGS_DISPLAY_MODES.includes(mode)) return;
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // storage unavailable: the preference lasts for the session only
  }
}
