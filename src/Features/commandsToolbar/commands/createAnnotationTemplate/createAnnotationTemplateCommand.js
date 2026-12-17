import PlaylistAdd from "@mui/icons-material/PlaylistAdd";

import { setCreateAnnotationTemplateDialogOpen } from "../../commandsToolbarSlice";

import { NOT_OFFERED_STATE } from "../../utils/getCommandState";
import { isBusinessObjectsModuleKey } from "Features/businessObjects/utils/businessObjectModuleKeys";

// « Nouveau gabarit » (N): opens the annotation template creation dialog
// with its « Liste » section on top — the template lands in the selected
// listing (another one can be picked), or in a new listing created with it
// while none is selected. Sits right after the templates popper toggle, at
// the head of the toolbar. The dialog is mounted by the toolbar
// (DialogCreateAnnotationTemplateFromCommand) and opened through the slice,
// so the hotkey works whether the button is displayed or not. Not a
// DRAWING_COMMAND: templates can be prepared before the scope has a base map.
// Not offered in the business-objects modules, where N creates an object of
// the module instead (CREATE_BUSINESS_OBJECT).
// Run from the N hotkey (`options.fromHotkey`), the dialog opens on its
// « Saisie rapide » tab; from the button, on « Gabarit ».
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
    // business-objects modules: « Nouvel objet » takes the place and the key
    if (isBusinessObjectsModuleKey(ctx.viewerKey)) return NOT_OFFERED_STATE;
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    return { enabled: true };
  },
  run(ctx, { dispatch }, variantKey, options) {
    dispatch(
      setCreateAnnotationTemplateDialogOpen({
        open: true,
        source: options?.fromHotkey ? "HOTKEY" : null,
      })
    );
  },
};
