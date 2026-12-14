import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import {
  selectCreateBusinessObjectDialogOpen,
  setCreateBusinessObjectDialogOpen,
} from "../../commandsToolbarSlice";

import DialogCreateBusinessObject from "Features/businessObjects/components/DialogCreateBusinessObject";

import db from "App/db/db";

// Dialog of « Nouvel objet » (CREATE_BUSINESS_OBJECT), mounted once by the
// toolbar and opened through the slice (button or N hotkey). The level the
// tree is opened on (businessObjects.treeScopeId) is read when the dialog
// opens: the new object goes under it, like with the « + » row of the tree.
export default function DialogCreateBusinessObjectFromCommand() {
  const dispatch = useDispatch();

  // data

  const open = useSelector(selectCreateBusinessObjectDialogOpen);
  const treeScopeId = useSelector((s) => s.businessObjects.treeScopeId);

  // undefined while loading, null = root level
  const parentBusinessObject = useLiveQuery(async () => {
    if (!open || !treeScopeId) return null;
    const businessObject = await db.businessObjects.get(treeScopeId);
    return businessObject && !businessObject.deletedAt ? businessObject : null;
  }, [open, treeScopeId]);

  // render

  if (!open || parentBusinessObject === undefined) return null;

  return (
    <DialogCreateBusinessObject
      open
      onClose={() => dispatch(setCreateBusinessObjectDialogOpen(false))}
      parentBusinessObject={parentBusinessObject}
    />
  );
}
