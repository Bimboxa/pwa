import CreateNewFolderOutlined from "@mui/icons-material/CreateNewFolderOutlined";

import { setAnnotationGroupsDialog } from "../../commandsToolbarSlice";

// « Ajouter un groupe »: opens the creation dialog of an annotation group of
// the scope (Features/annotationGroups). With annotations selected, the
// dialog offers to move them into the new group. The dialog is mounted by
// the toolbar (DialogsAnnotationGroupsFromCommand) and opened through the
// slice.
export default {
  key: "ADD_ANNOTATION_GROUP",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Ajouter un groupe",
  Icon: CreateNewFolderOutlined,
  getState(ctx) {
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    dispatch(setAnnotationGroupsDialog("CREATE"));
  },
};
