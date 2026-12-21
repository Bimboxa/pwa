import { useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  selectAnnotationGroupsDialog,
  setAnnotationGroupsDialog,
} from "../../commandsToolbarSlice";
import { selectSelectedItems } from "Features/selection/selectionSlice";

import DialogCreateAnnotationGroup from "Features/annotationGroups/components/DialogCreateAnnotationGroup";
import DialogManageAnnotationGroups from "Features/annotationGroups/components/DialogManageAnnotationGroups";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import { getSelectedAnnotationIds } from "../../hooks/useCommandsContext";

// Dialogs of « Ajouter un groupe » (ADD_ANNOTATION_GROUP) and « Gérer les
// groupes » (MANAGE_ANNOTATION_GROUPS), mounted once by the toolbar and
// opened through the slice (commandsToolbar.annotationGroupsDialog:
// "CREATE" | "MANAGE" | null). The creation dialog offers to move the
// selected annotations into the new group.
export default function DialogsAnnotationGroupsFromCommand() {
  const dispatch = useDispatch();

  // data

  const dialog = useSelector(selectAnnotationGroupsDialog);
  const selectedItems = useSelector(selectSelectedItems);
  const { isReadOnly } = useReadOnlyScope();

  // helpers

  const selectedAnnotationIds = useMemo(
    () => getSelectedAnnotationIds(selectedItems),
    [selectedItems]
  );

  // handlers

  const handleClose = () => dispatch(setAnnotationGroupsDialog(null));

  // render

  if (dialog === "CREATE")
    return (
      <DialogCreateAnnotationGroup
        open
        annotationIds={selectedAnnotationIds}
        onClose={handleClose}
      />
    );
  if (dialog === "MANAGE")
    return (
      <DialogManageAnnotationGroups
        open
        readOnly={isReadOnly}
        onClose={handleClose}
      />
    );
  return null;
}
