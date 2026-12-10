import PlaylistAdd from "@mui/icons-material/PlaylistAdd";

import { setCreateAnnotationTemplateDialogOpen } from "../../commandsToolbarSlice";

// « Nouveau gabarit » (N): opens the annotation template creation dialog
// with its « Liste » section on top — the template lands in the selected
// listing (another one can be picked), or in a new listing created with it
// while none is selected. Sits right after the templates popper toggle, at
// the head of the toolbar. The dialog is mounted by the toolbar
// (DialogCreateAnnotationTemplateFromCommand) and opened through the slice,
// so the hotkey works whether the button is displayed or not. Not a
// DRAWING_COMMAND: templates can be prepared before the scope has a base map.
export default {
  key: "CREATE_ANNOTATION_TEMPLATE",
  usesSelection: false,
  label: "Nouveau gabarit",
  Icon: PlaylistAdd,
  hotkey: {
    key: "n",
    plainOnly: true,
    // The meshing mode owns "n" (« Numéro de la maille »).
    yieldWhen: (state) => Boolean(state.threedEditor.meshingMode.active),
  },
  getState(ctx) {
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    dispatch(setCreateAnnotationTemplateDialogOpen(true));
  },
};
