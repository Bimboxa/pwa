import PlaylistAdd from "@mui/icons-material/PlaylistAdd";

import { setCreateBusinessObjectDialogOpen } from "../../commandsToolbarSlice";

import { NOT_OFFERED_STATE } from "../../utils/getCommandState";
import { getBusinessObjectTypeKeyFromModuleKey } from "Features/businessObjects/utils/businessObjectModuleKeys";
import resolveBusinessObjectType from "Features/businessObjects/utils/resolveBusinessObjectType";

// « Nouvel objet » (N) — business-objects modules only, where it takes the
// place and the hotkey of « Nouveau gabarit »: opens the creation dialog of
// an object of the module (« Nouvelle quantité » in Quantités, « Nouvel
// ouvrage », « Nouvelle tâche »… the label follows the module's type), with
// its target listing on top and a « Création rapide » tab. The dialog is
// mounted by the toolbar (DialogCreateBusinessObjectFromCommand) and opened
// through the slice, so the hotkey works whether the button is displayed or
// not. Not a DRAWING_COMMAND: objects do not need a base map.
export default {
  key: "CREATE_BUSINESS_OBJECT",
  usesSelection: false,
  label: "Nouvel objet",
  getLabel(ctx) {
    const typeKey = getBusinessObjectTypeKeyFromModuleKey(ctx.viewerKey);
    if (!typeKey) return null;
    return resolveBusinessObjectType({
      typeKey,
      appConfigStringsByType: ctx.appConfig?.strings?.businessObjectTypes,
    }).strings.newObject;
  },
  Icon: PlaylistAdd,
  hotkey: {
    key: "n",
    plainOnly: true,
    // The meshing mode owns "n" (« Numéro de la maille »).
    yieldWhen: (state) => Boolean(state.threedEditor.meshingMode.active),
  },
  getState(ctx) {
    if (!getBusinessObjectTypeKeyFromModuleKey(ctx.viewerKey))
      return NOT_OFFERED_STATE;
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    dispatch(setCreateBusinessObjectDialogOpen(true));
  },
};
