import { useDispatch, useSelector } from "react-redux";

import {
  selectLevelPlanesDialogOpen,
  setLevelPlanesDialogOpen,
} from "../../commandsToolbarSlice";

import DialogManageLevelPlanes from "Features/levelPlanes/components/DialogManageLevelPlanes";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

// Dialog of « Gestionnaire des plans de niveau » (MANAGE_LEVEL_PLANES),
// mounted once by the toolbar and opened through the slice
// (commandsToolbar.levelPlanesDialogOpen). Rendered only while open: it
// resolves the annotations of the base map.
export default function DialogManageLevelPlanesFromCommand() {
  const dispatch = useDispatch();

  // data

  const open = useSelector(selectLevelPlanesDialogOpen);
  const { isReadOnly } = useReadOnlyScope();

  // render

  if (!open) return null;
  return (
    <DialogManageLevelPlanes
      open
      readOnly={isReadOnly}
      onClose={() => dispatch(setLevelPlanesDialogOpen(false))}
    />
  );
}
