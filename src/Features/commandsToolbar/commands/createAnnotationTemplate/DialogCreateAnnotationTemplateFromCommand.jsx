import { useDispatch, useSelector } from "react-redux";

import {
  selectCreateAnnotationTemplateDialogOpen,
  selectCreateAnnotationTemplateDialogSource,
  setCreateAnnotationTemplateDialogOpen,
} from "../../commandsToolbarSlice";

import DialogCreateAnnotationTemplate from "Features/annotations/components/DialogCreateAnnotationTemplate";

// Dialog of « Nouveau gabarit » (CREATE_ANNOTATION_TEMPLATE), mounted once by
// the toolbar and opened through the slice (button or N hotkey). The target
// listing starts on the listing selected when the dialog opens, then belongs
// to the dialog (its « Liste » section). Opened from the hotkey, the dialog
// starts on its « Saisie rapide » tab (the keyboard user wants to go fast);
// from a button, on « Gabarit ».
export default function DialogCreateAnnotationTemplateFromCommand() {
  const dispatch = useDispatch();

  // data

  const open = useSelector(selectCreateAnnotationTemplateDialogOpen);
  const source = useSelector(selectCreateAnnotationTemplateDialogSource);
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);

  // render

  if (!open) return null;

  return (
    <DialogCreateAnnotationTemplate
      open
      onClose={() => dispatch(setCreateAnnotationTemplateDialogOpen(false))}
      listingId={selectedListingId}
      withListingPicker
      initialKind={source === "HOTKEY" ? "QUICK_TEXT" : "TEMPLATE"}
    />
  );
}
