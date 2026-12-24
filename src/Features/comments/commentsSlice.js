import { createSlice } from "@reduxjs/toolkit";

const commentsInitialState = {
  // COMMENT listing displayed by the panel, the pills strip and the scene
  // pins. Null = the first comment listing of the scope.
  selectedListingId: null,
  // Comment whose content is displayed in the floating panel.
  openedCommentId: null,
  // The floating panel shows the editor (Comments module only).
  isEditing: false,
  // "+ Commentaire localisé" armed: the next click in the displayed editor
  // (2D or 3D) picks the location of the new comment.
  isLocating: false,
  openDialogCreateListing: false,
  // Pins of the located infos hidden in the editors (count chip of the
  // strip). Session state.
  pinsHidden: false,
  // Infos bar (strip, pins, floating panel) hidden in the modules carrying
  // the commands toolbar (TOGGLE_COMMENTS_BAR command). Session state.
  barHidden: false,
};

export const commentsSlice = createSlice({
  name: "comments",
  initialState: commentsInitialState,
  reducers: {
    setSelectedCommentListingId: (state, action) => {
      if (state.selectedListingId === (action.payload ?? null)) return;
      state.selectedListingId = action.payload ?? null;
      state.openedCommentId = null;
      state.isEditing = false;
    },
    setOpenedCommentId: (state, action) => {
      state.openedCommentId = action.payload ?? null;
      state.isEditing = false;
    },
    // Opens a comment straight in its editor (right after its creation).
    openCommentForEditing: (state, action) => {
      state.openedCommentId = action.payload ?? null;
      state.isEditing = Boolean(action.payload);
    },
    setIsEditingComment: (state, action) => {
      state.isEditing = Boolean(action.payload);
    },
    setIsLocatingComment: (state, action) => {
      state.isLocating = Boolean(action.payload);
    },
    setOpenDialogCreateCommentListing: (state, action) => {
      state.openDialogCreateListing = Boolean(action.payload);
    },
    toggleCommentPinsHidden: (state) => {
      state.pinsHidden = !state.pinsHidden;
    },
    toggleCommentsBarHidden: (state) => {
      state.barHidden = !state.barHidden;
      // hiding the bar cancels an armed location pick
      if (state.barHidden) state.isLocating = false;
    },
  },
});

export const {
  setSelectedCommentListingId,
  setOpenedCommentId,
  openCommentForEditing,
  setIsEditingComment,
  setIsLocatingComment,
  setOpenDialogCreateCommentListing,
  toggleCommentPinsHidden,
  toggleCommentsBarHidden,
} = commentsSlice.actions;

export default commentsSlice.reducer;
