import IconAnnotationGroup from "Features/icons/IconAnnotationGroup";

import { setAnnotationGroupsDialog } from "../../commandsToolbarSlice";

// « Gérer les groupes »: opens the list of the scope's annotation groups
// (Features/annotationGroups) — drag to reorder, rename, delete, add. Read
// only in a read-only scope (the dialog then just lists the groups).
export default {
  key: "MANAGE_ANNOTATION_GROUPS",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Gérer les groupes",
  Icon: IconAnnotationGroup,
  getState() {
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    dispatch(setAnnotationGroupsDialog("MANAGE"));
  },
};
