// The scale figure (« Personnage ») as a selection item of the shared
// selection slice: a single item, no node — like a base map. Selected by a
// click on the character in the 3D editor; the 3D « Déplacer » tool then
// carries it whatever its grab click lands on.
export const SCALE_FIGURE_ITEM_TYPE = "SCALE_FIGURE";

export const SCALE_FIGURE_SELECTION_ITEM = Object.freeze({
  id: SCALE_FIGURE_ITEM_TYPE,
  type: SCALE_FIGURE_ITEM_TYPE,
});

export const selectIsScaleFigureSelected = (state) => {
  const items = state.selection.selectedItems;
  return items.length === 1 && items[0]?.type === SCALE_FIGURE_ITEM_TYPE;
};
