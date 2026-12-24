import { createSlice } from "@reduxjs/toolkit";

const tableAnnotationsInitialState = {
  // Id of the TABLE annotation whose table is open in the editor dialog
  // (DialogEditAnnotationTable), null when closed.
  editedAnnotationId: null,
};

export const tableAnnotationsSlice = createSlice({
  name: "tableAnnotations",
  initialState: tableAnnotationsInitialState,
  reducers: {
    setEditedTableAnnotationId: (state, action) => {
      state.editedAnnotationId = action.payload ?? null;
    },
  },
});

export const { setEditedTableAnnotationId } = tableAnnotationsSlice.actions;

export default tableAnnotationsSlice.reducer;
