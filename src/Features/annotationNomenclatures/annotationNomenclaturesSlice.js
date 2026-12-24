import { createSlice } from "@reduxjs/toolkit";

const annotationNomenclaturesInitialState = {
  // « Afficher / masquer les nomenclatures »: view toggle of the session
  // (tables + items), on by default.
  showNomenclatures: true,
  // Nomenclature (TABLE annotation id) the next items are added to: the one
  // « Ajouter un item » was last armed for.
  activeNomenclatureId: null,
};

export const annotationNomenclaturesSlice = createSlice({
  name: "annotationNomenclatures",
  initialState: annotationNomenclaturesInitialState,
  reducers: {
    setShowNomenclatures: (state, action) => {
      state.showNomenclatures = Boolean(action.payload);
    },
    setActiveNomenclatureId: (state, action) => {
      state.activeNomenclatureId = action.payload ?? null;
    },
  },
});

export const { setShowNomenclatures, setActiveNomenclatureId } =
  annotationNomenclaturesSlice.actions;

export const selectShowNomenclatures = (s) =>
  s.annotationNomenclatures.showNomenclatures;
export const selectActiveNomenclatureId = (s) =>
  s.annotationNomenclatures.activeNomenclatureId;

export default annotationNomenclaturesSlice.reducer;
