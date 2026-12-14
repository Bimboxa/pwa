import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";

import FormBusinessObjectFields from "./FormBusinessObjectFields";

import useCreateBusinessObject from "../hooks/useCreateBusinessObject";
import useUpdateBusinessObject from "../hooks/useUpdateBusinessObject";
import useBusinessObjectFormState from "../hooks/useBusinessObjectFormState";
import useBusinessObjectTypeOfListing from "../hooks/useBusinessObjectTypeOfListing";

// Create / edit form of a business object. The field set follows the
// listing type (businessObjectTypesCatalog features): code + label +
// optional description + "Titre" for every type; quantity unit (free text),
// reference quantity and color for the types carrying them; tasks (feature hoursBudget) replace the unit with the
// hours ratio as a compact one-line row (FieldHoursRatioCompact, the ratio
// carries its own unit) and have no color (feature color false). The stored
// ratio is always hours per unit, the mode toggle only flips the displayed
// number. Types without the features code / titleRows / quantities (issues)
// drop those fields: label + description only. Edit mode when
// `businessObject` is provided.
export default function DialogBusinessObjectForm({
  open,
  listing,
  parentBusinessObject,
  businessObject,
  onClose,
}) {
  const createBusinessObject = useCreateBusinessObject();
  const updateBusinessObject = useUpdateBusinessObject();

  // data

  const type = useBusinessObjectTypeOfListing(listing);

  // state (fields: FormBusinessObjectFields)

  const form = useBusinessObjectFormState({
    type,
    parentBusinessObject,
    businessObject,
  });
  const { isEdit, canSubmit } = form;

  // strings

  const title = isEdit
    ? type.strings.editObject
    : parentBusinessObject
      ? `${type.strings.newChildPrefix} "${parentBusinessObject.label}"`
      : type.strings.newObject;

  // handlers

  async function handleSubmit() {
    if (!canSubmit) return;
    if (isEdit) {
      await updateBusinessObject(businessObject.id, form.getProps());
    } else {
      await createBusinessObject({
        listing,
        parentId: parentBusinessObject?.id ?? null,
        ...form.getProps(),
      });
    }
    onClose();
  }

  // render

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <FormBusinessObjectFields form={form} onSubmit={handleSubmit} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Annuler</Button>
        <Button
          variant="contained"
          onClick={handleSubmit}
          disabled={!canSubmit}
        >
          {isEdit ? "Modifier" : "Créer"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
