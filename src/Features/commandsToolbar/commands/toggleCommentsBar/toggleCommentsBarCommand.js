import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

import { toggleCommentsBarHidden } from "Features/comments/commentsSlice";

import { ALL_EDITORS } from "../../constants/commandEditors";

// « Barre d'infos » (2D + 3D — Features/comments): shows / hides the infos
// bar laid over the editors (pills strip, pins of the located infos and the
// floating panel of the opened info). Session state (comments.barHidden).
// The only Infos command of the toolbar: the infos themselves are created
// from the bar's own buttons. Offered in the Infos module and, while that
// module is enabled in the scope (ctx.commentsModuleEnabled), in every other
// module carrying the toolbar; left out of it otherwise.
export default {
  key: "TOGGLE_COMMENTS_BAR",
  usesSelection: false,
  // the bar is not bound to the selection: its toggle stays in the toolbar
  keepOnSelection: true,
  label: "Afficher / masquer la barre d'infos",
  Icon: InfoOutlinedIcon,
  editors: ALL_EDITORS,
  getState(ctx) {
    if (ctx.viewerKey !== "COMMENTS" && !ctx.commentsModuleEnabled) {
      return { enabled: false, hidden: true, reason: "Module Infos désactivé" };
    }
    return { enabled: true, active: !ctx.commentsBarHidden };
  },
  run(ctx, { dispatch }) {
    dispatch(toggleCommentsBarHidden());
  },
};
