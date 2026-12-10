import AutoAwesome from "@mui/icons-material/AutoAwesome";

import ButtonAutoDetection from "./ButtonAutoDetection";
import { NOT_OFFERED_STATE } from "../../utils/getCommandState";

// « Détection auto » (Features/aiSessions): opens the launch dialog of an AI
// session on the selected listing — same dialog and icon as the entry of the
// listing's ··· menu (MenuMoreActionsActiveListing). Only shown in the Dessin
// module, while a listing is selected and a base map is displayed; left out
// everywhere else, and when the organisation has no AI relay.
export default {
  key: "AUTO_DETECTION",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Détection auto",
  Icon: AutoAwesome,
  Button: ButtonAutoDetection,
  isOffered: (appConfig) =>
    Boolean(appConfig?.features?.assistantRelay?.enabled),
  getState(ctx) {
    if (ctx.viewerKey !== "MAP") return NOT_OFFERED_STATE;
    if (!ctx.selectedListingId || !ctx.baseMap?.id) return NOT_OFFERED_STATE;
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    return { enabled: true };
  },
};
