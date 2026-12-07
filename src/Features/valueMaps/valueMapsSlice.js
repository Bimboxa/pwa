import { createSlice } from "@reduxjs/toolkit";

const STORAGE_KEY = "krto.valueMaps.display";

function load() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function save(displayByListingId) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(displayByListingId));
  } catch {
    // private mode / quota: the display state just does not persist
  }
}

// Display state of the value-map listings (Features/valueMaps): which field
// and variant each listing shows, and its opacity. A device preference — the
// maps themselves live in services/valueMapsDb, and whether a listing is
// hidden is the listings' own eye (listings.hiddenListingsIds).
const initialState = {
  // { [listingId]: { fieldKey, variantKey, opacity } }
  displayByListingId: load(),
};

const valueMapsSlice = createSlice({
  name: "valueMaps",
  initialState,
  reducers: {
    setValueMapDisplay: (state, action) => {
      const { listingId, changes } = action.payload ?? {};
      if (!listingId) return;
      state.displayByListingId[listingId] = {
        ...state.displayByListingId[listingId],
        ...changes,
      };
      save(state.displayByListingId);
    },
  },
});

export const { setValueMapDisplay } = valueMapsSlice.actions;

export default valueMapsSlice.reducer;
